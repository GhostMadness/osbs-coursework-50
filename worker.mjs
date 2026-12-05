import { fork } from 'node:child_process';
import { rm, rename } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { db, jobDir, log, now, takeNext } from './store.mjs';

function setting(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error('Недопустимое значение ' + name);
  return value;
}
const limit = setting('WORKERS', 1, 1, 2);
const timeout = setting('JOB_TIMEOUT_MS', 120000, 1, 600000);
const testDelay = setting('TEST_DELAY_MS', 0, 0, 10000);
const active = new Map();
let stopping = false;

function failed(id, code, message, pid) {
  db.prepare("UPDATE jobs SET state='failed',finishedAt=?,error=? WHERE id=? AND state='running'")
    .run(now(), JSON.stringify({ code, message }), id);
  log('failed', id, { code, message, pid });
}

async function cleanUnpublished(id) {
  for (const name of ['staging', 'results']) {
    await rm(path.join(jobDir(id), name), { recursive: true, force: true });
  }
}

// systemd starts a single supervisor and clears its previous control group first.
for (const { id } of db.prepare("SELECT id FROM jobs WHERE state='running'").all()) {
  await cleanUnpublished(id);
  failed(id, 'interrupted', 'Предыдущий обработчик был остановлен', null);
}

function stop() {
  stopping = true;
  for (const child of active.values()) child.kill('SIGKILL');
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

async function run(job) {
  const dir = jobDir(job.id);
  let child, timer, timedOut = false;
  try {
    child = fork(new URL('./process-job.mjs', import.meta.url), [], { stdio: ['ignore','inherit','inherit','ipc'] });
    active.set(job.id, child);
    log('started', job.id, { pid: child.pid });
    let answer;
    child.on('message', value => { answer = value; });
    const exit = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeout);
    child.send({ dir, inputs: job.inputs, params: job.params, testDelay });
    const code = await exit;
    clearTimeout(timer);
    if (code !== 0 || !answer?.artifacts || stopping || timedOut) {
      throw new Error(answer?.message || 'Дочерний процесс остановлен');
    }
    const results = answer.artifacts.map(a => ({ ...a, url: '/api/jobs/' + job.id + '/results/' + a.name }));
    await rename(path.join(dir, 'staging'), path.join(dir, 'results'));
    db.prepare("UPDATE jobs SET state='succeeded',finishedAt=?,results=? WHERE id=? AND state='running'")
      .run(now(), JSON.stringify(results), job.id);
    log('succeeded', job.id, { pid: child.pid });
  } catch (error) {
    const code = stopping ? 'interrupted' : timedOut ? 'timeout' : 'processing_error';
    await cleanUnpublished(job.id);
    failed(job.id, code, timedOut ? 'Время обработки истекло' : error.message, child?.pid);
  } finally {
    clearTimeout(timer);
    active.delete(job.id);
  }
}

while (!stopping || active.size) {
  while (!stopping && active.size < limit) {
    const job = takeNext();
    if (!job) break;
    void run(job).catch(error => { console.error(error); process.exit(1); });
  }
  await delay(150);
}
db.close();
