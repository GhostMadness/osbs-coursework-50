// Isolated API and worker processes. Does not connect to systemd or the installed database.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { unzipSync } from 'fflate';
import { verifyResults } from './verify-results.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
if (!process.argv[2]) throw new Error('Укажите путь к учебному комплекту');
const kit = path.resolve(process.argv[2]);
const temp = await mkdtemp(path.join(os.tmpdir(), 'filelab50-'));
const caseDir = path.join(kit, 'cases', '50');
const report = { date: new Date().toISOString(), node: process.version, os: os.platform(), checks: [], series: [] };
const services = [];
let url, api, worker;
function launch(script, env = {}, args = []) {
  const child = spawn(process.execPath, [script, ...args], { cwd: root,
    env: { ...process.env, DATA_DIR: path.join(temp, 'data'), PORT: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'] });
  child.lines = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', b => { child.lines += b.toString(); });
  child.ended = once(child, 'close').then(([code]) => code);
  if (['src/server.mjs','src/worker.mjs'].includes(script)) services.push(child);
  return child;
}
async function stop(child) {
  if (child) { child.kill('SIGKILL'); await child.ended; }
}
async function waitFor(fn, note, ms = 10000) {
  const end = Date.now() + ms;
  do { const value = await fn(); if (value) return value; await delay(50); } while (Date.now() < end);
  throw new Error('Истёк срок проверки: ' + note);
}
async function startAPI() {
  api = launch('src/server.mjs');
  const match = await waitFor(() => api.lines.match(/"port":(\d+)/), 'запуск API');
  url = 'http://127.0.0.1:' + match[1];
}
function startWorker(env = {}) { worker = launch('src/worker.mjs', env); }
const check = message => { report.checks.push(message); console.log('OK', message); };
async function post(packages, files = [['same.bin','aaa'],['same.bin','bbb'],['пустой.bin','']]) {
  const form = new FormData();
  form.set('params', typeof packages === 'string' ? packages : JSON.stringify({ packages }));
  for (const [name, data] of files) form.append('files', new Blob([data]), name);
  return fetch(url + '/api/jobs', { method: 'POST', body: form });
}
async function submit() { const res = await post(2); assert.equal(res.status, 202); return (await res.json()).id; }
const getJob = async id => (await fetch(url + '/api/jobs/' + id)).json();
const waitState = (id, state) => waitFor(async () => { const j = await getJob(id); return j.state === state && j; }, state);
try {
  await startAPI(); startWorker();
  for (const [route, file] of [['/', 'index.html'], ['/app.js', 'app.js']]) {
    const response = await fetch(url + route);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), await readFile(path.join(root, 'public', file), 'utf8'));
  }
  check('Главная страница и клиентский JavaScript доступны по HTTP');
  const output = path.join(temp, 'official');
  const examiner = launch(path.join(kit, 'check-http.mjs'), {}, [url, caseDir, output]);
  assert.equal(await examiner.ended, 0, examiner.lines);
  report.official = await verifyResults(caseDir, output);
  check('Контрольный набор варианта 50, JSON, состав и байты обоих ZIP');
  const special = await waitState(await submit(), 'succeeded');
  const reply = await (await fetch(url + special.results[0].url)).json();
  assert.deepEqual(reply.packages.map(p => p.files.map(f => f.index)), [[1,3],[2]]);
  assert.equal(reply.packages[0].files[1].name, 'пустой.bin');
  for (const [i, artifact] of special.results.slice(1).entries()) {
    const content = unzipSync(new Uint8Array(await (await fetch(url + artifact.url)).arrayBuffer()));
    assert.equal(Buffer.from(content[reply.packages[i].files[0].entry]).toString(), ['aaa','bbb'][i]);
    if (i === 0) assert.equal(content[reply.packages[0].files[1].entry].length, 0);
  }
  assert.equal((await post(3)).status, 202);
  for (const p of ['{', 1, 4, 2.5]) assert.equal((await post(p)).status, 400);
  assert.equal((await post(2, [['x','1']])).status, 400);
  const many = Array.from({length: 11}, (_, i) => [String(i), 'x']);
  assert.equal((await post(2, many)).status, 400);
  const tenMiB = Buffer.alloc(10 * 1024 * 1024);
  assert.equal((await post(2, [['a', tenMiB], ['b', '']])).status, 202);
  assert.equal((await post(5, Array.from({length:5}, (_, i) => [String(i), tenMiB]))).status, 202);
  assert.equal((await post(2, [['a', Buffer.alloc(tenMiB.length+1)], ['b','']])).status, 413);
  assert.equal((await post(2, Array.from({length:6}, (_, i) => [String(i), tenMiB]))).status, 413);
  assert.equal((await fetch(url + '/api/jobs/missing')).status, 404);
  check('Пустой файл, одинаковые имена и размеры, другой параметр, ошибки ввода, пределы размеров');
  // Wait until even the accepted boundary test has finished before changing supervisors.
  await waitFor(async () => (await (await fetch(url+'/api/jobs')).json()).jobs.every(j => j.state === 'succeeded'), 'очистка очереди');
  await stop(worker); worker = null;
  for (const limit of [1,2]) {
    const ids = []; for (let i=0; i<3; i++) ids.push(await submit());
    for (const id of ids) assert.equal((await getJob(id)).state, 'queued');
    startWorker({ WORKERS: String(limit), TEST_DELAY_MS: '1000' });
    await waitState(ids[0], 'running');
    assert.equal((await fetch(url + '/api/jobs/' + ids[0] + '/results/distribution.json')).status, 404);
    assert.equal((await (await fetch(url + '/api/health')).json()).status, 'ok');
    if (limit === 1) { await stop(api); await startAPI(); }
    const jobs = await Promise.all(ids.map(id => waitState(id, 'succeeded')));
    const times = jobs.map(j => ({ id:j.id, start:Date.parse(j.startedAt), end:Date.parse(j.finishedAt),
      waitMs:Date.parse(j.startedAt)-Date.parse(j.createdAt), runMs:Date.parse(j.finishedAt)-Date.parse(j.startedAt) }));
    const peak = Math.max(...times.map(t => times.filter(x => x.start <= t.start && t.start < x.end).length));
    assert.equal(peak, limit); report.series.push({limit, peak, times});
    await stop(worker); worker = null;
  }
  check('Очередь при остановленном worker, серии из трёх заданий, лимиты 1 и 2, отдельный перезапуск API');
  startWorker({TEST_DELAY_MS:'3000'});
  const interrupted = await submit(); await waitState(interrupted,'running');
  const queued = await submit(); await stop(worker);
  startWorker();
  const failed = await waitState(interrupted,'failed');
  assert.equal(failed.error.code,'interrupted'); assert.deepEqual(failed.results,[]);
  await waitState(queued,'succeeded');
  report.interrupted = {id:interrupted, error:failed.error, following:queued};
  await stop(worker);
  startWorker({JOB_TIMEOUT_MS:'200', TEST_DELAY_MS:'1000'});
  const timed = await waitState(await submit(),'failed');
  assert.equal(timed.error.code,'timeout');
  check('Прерывание активного задания, продолжение очереди, тайм-аут');
  report.outcome = 'passed';
} finally {
  await stop(worker); await stop(api);
  report.events = services.flatMap(child => child.lines.split(/\r?\n/).filter(s => s.startsWith('{"time":')).map(s => JSON.parse(s)))
    .sort((a,b) => a.time.localeCompare(b.time));
  await writeFile(path.join(temp,'checks.json'), JSON.stringify(report,null,2));
  console.log('Отчёты и скачанные артефакты:', temp);
}
