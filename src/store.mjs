import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export const dataDir = path.resolve(process.env.DATA_DIR || '.local-data');
export const jobDir = id => path.join(dataDir, 'jobs', id);
export const now = () => new Date().toISOString();
export function log(event, id, fields = {}) {
  console.log(JSON.stringify({ time: now(), event, id, ...fields }));
}

mkdirSync(path.join(dataDir, 'jobs'), { recursive: true });
export const db = new DatabaseSync(path.join(dataDir, 'jobs.sqlite'));
db.exec(`
  PRAGMA busy_timeout=5000;
  PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL CHECK(state IN ('queued','running','succeeded','failed')),
    createdAt TEXT NOT NULL, startedAt TEXT, finishedAt TEXT,
    params TEXT NOT NULL, inputs TEXT NOT NULL,
    error TEXT, results TEXT NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS queue_order ON jobs(state, createdAt);
`);

export function describe(row) {
  return { ...row, params: JSON.parse(row.params), inputs: JSON.parse(row.inputs),
    results: JSON.parse(row.results), error: JSON.parse(row.error) };
}

export function takeNext() {
  const row = db.prepare(`UPDATE jobs SET state='running', startedAt=?
    WHERE rowid=(SELECT rowid FROM jobs WHERE state='queued' ORDER BY createdAt,rowid LIMIT 1)
    RETURNING *`).get(now());
  return row && describe(row);
}
