import express from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, describe, jobDir, log, now } from './store.mjs';
import { bad, receive } from './upload.mjs';

const version = (await readFile(new URL('../VERSION', import.meta.url), 'utf8')).trim();
const app = express();
app.disable('x-powered-by');
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.get('/api/health', (req, res) => res.json({ status: 'ok', version, topic: '50' }));
app.post('/api/jobs', async (req, res) => {
  const id = randomUUID(), dir = jobDir(id);
  await mkdir(dir);
  let job;
  try {
    job = await receive(req, dir);
    db.prepare(`INSERT INTO jobs(id,state,createdAt,params,inputs) VALUES(?,'queued',?,?,?)`)
      .run(id, now(), JSON.stringify(job.params), JSON.stringify(job.inputs));
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  log('accepted', id, { files: job.inputs.length, packages: job.params.packages });
  res.status(202).json({ id, state: 'queued' });
});
app.get('/api/jobs', (req, res) => {
  const jobs = db.prepare('SELECT id,state,createdAt FROM jobs ORDER BY createdAt DESC,rowid DESC LIMIT 100').all();
  res.json({ jobs });
});
app.param('id', (req, res, next, id) => {
  const row = db.prepare('SELECT * FROM jobs WHERE id=?').get(id);
  if (!row) return next(bad(404, 'Задание не найдено'));
  req.job = describe(row);
  next();
});
app.get('/api/jobs/:id', (req, res) => res.json(req.job));
app.get('/api/jobs/:id/results/:name', (req, res) => {
  const job = req.job;
  const artifact = job.results.find(item => item.name === req.params.name);
  if (job.state !== 'succeeded' || !artifact) throw bad(404, 'Готовый результат не найден');
  res.download(path.join(jobDir(job.id), 'results', artifact.name), artifact.name);
});
app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url))));
app.use((req, res) => res.status(404).json({ message: 'Адрес не найден' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ message: status >= 500 ? 'Внутренняя ошибка сервера' : error.message });
});
const server = app.listen(Number(process.env.PORT || 3000), '127.0.0.1', () => {
  log('listening', null, { port: server.address().port });
});
