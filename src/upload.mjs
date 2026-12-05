import Busboy from 'busboy';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MiB = 1024 * 1024;
export const bad = (status, message) => Object.assign(new Error(message), { status });

export async function receive(req, dir) {
  if (!req.is('multipart/form-data')) throw bad(400, 'Ожидается multipart/form-data');
  if (Number(req.headers['content-length']) > 64 * MiB) throw bad(413, 'Тело запроса больше 64 MiB');
  let form;
  try {
    form = Busboy({ headers: req.headers, defParamCharset: 'utf8',
      limits: { files: 10, fields: 1, fileSize: 10 * MiB + 1, fieldSize: 4096 } });
  } catch { throw bad(400, 'Некорректная multipart-форма'); }

  let total = 0, params, problem;
  const inputs = [], writes = [], streams = new Set();
  const reject = (status, message) => { problem ??= bad(status, message); };
  form.on('filesLimit', () => reject(400, 'Допустимо не более 10 файлов'));
  form.on('fieldsLimit', () => reject(400, 'Ожидается одно поле params'));
  form.on('field', (key, value, info) => {
    if (key !== 'params' || info.valueTruncated) return reject(400, 'Некорректное поле параметров');
    try { params = JSON.parse(value); } catch { reject(400, 'В params требуется корректный JSON'); }
  });
  form.on('file', (field, stream, info) => {
    if (field !== 'files') reject(400, 'Для файлов используйте поле files');
    const index = inputs.length + 1;
    const input = { index, name: info.filename || 'file', size: 0, stored: 'input-' + index };
    inputs.push(input);
    streams.add(stream);
    const count = new Transform({ transform(chunk, encoding, done) {
      total += chunk.length;
      input.size += chunk.length;
      if (total > 50 * MiB || input.size > 10 * MiB) reject(413, 'Лимит 10 MiB на файл и 50 MiB на задание');
      done(null, problem ? undefined : chunk);
    } });
    writes.push(pipeline(stream, count, createWriteStream(path.join(dir, input.stored), { flags: 'wx' }))
      .catch(error => { problem ??= error; }).finally(() => streams.delete(stream)));
  });
  const parsed = new Promise((resolve, fail) => {
    const abort = () => form.destroy(bad(400, 'Загрузка прервана'));
    req.once('aborted', abort);
    form.once('close', () => { req.off('aborted', abort); resolve(); });
    form.once('error', () => {
      for (const stream of streams) stream.destroy();
      fail(bad(400, 'Не удалось прочитать multipart-форму'));
    });
  });
  req.pipe(form);
  try { await parsed; } finally { await Promise.all(writes); }
  if (problem) throw problem;
  if (inputs.length < 2) throw bad(400, 'Для распределения нужно от 2 до 10 файлов');
  const count = params?.packages;
  if (!Number.isInteger(count) || count < 2 || count > 5 || count > inputs.length) {
    throw bad(400, 'packages должно быть целым от 2 до 5 и не больше числа файлов');
  }
  return { inputs, params: { packages: count } };
}
