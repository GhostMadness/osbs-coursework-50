import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { distribute } from '../src/distribute.mjs';

const caseDir = process.argv[2];
if (!caseDir) {
  console.error('Укажите путь к каталогу cases/50 из учебного комплекта.');
  process.exit(1);
}

function readCaseFile(name) {
  return JSON.parse(readFileSync(resolve(caseDir, name), 'utf8'));
}

const input = readCaseFile('case.json');
const expected = readCaseFile('expected.json').facts;
const files = input.files.map((path) => ({
  name: basename(path),
  size: statSync(resolve(caseDir, path)).size,
}));

const groups = distribute(files, input.params.packages);
const sizes = groups.map((group) => group.size);
assert.deepEqual(groups.map((group) => group.files), expected.packages);
assert.deepEqual(sizes, expected.sizes);
assert.equal(Math.max(...sizes) - Math.min(...sizes), expected.imbalance);
console.log('OK: контрольный случай из комплекта', groups);

const equalSizes = [
  { name: 'c', size: 6 },
  { name: 'b', size: 8 },
  { name: 'a', size: 6 },
];
assert.deepEqual(distribute(equalSizes, 2), [
  { files: ['b'], size: 8 },
  { files: ['c', 'a'], size: 12 },
]);
console.log('OK: равные по размеру файлы сохранили порядок ввода');

const threeGroups = distribute(files, 3);
assert.deepEqual(threeGroups, [
  { files: ['f1.bin'], size: 8 },
  { files: ['f2.bin'], size: 7 },
  { files: ['f3.bin', 'f4.bin'], size: 11 },
]);
console.log('OK: три пакета', threeGroups);

const sixFiles = Array.from({ length: 6 }, (_, index) => ({
  name: `file-${index + 1}`,
  size: 1,
}));
for (const count of [1, 6, 2.5, '2']) {
  assert.throws(() => distribute(sixFiles, count), RangeError);
}
assert.throws(() => distribute(files, 5), RangeError);
console.log('OK: отклонены 1, 6, дробное и строковое значения, а также 5 пакетов для 4 файлов');

for (const count of [2, 5]) {
  const boundaryFiles = sixFiles.slice(0, count);
  assert.deepEqual(distribute(boundaryFiles, count),
    boundaryFiles.map((file) => ({ files: [file.name], size: file.size })));
}
console.log('OK: для 2 и 5 файлов можно создать столько же пакетов');

const elevenFiles = Array.from({ length: 11 }, (_, i) => ({ name: String(i + 1), size: 1 }));
for (const length of [1, 11]) {
  assert.throws(() => distribute(elevenFiles.slice(0, length), 2), {
    name: 'RangeError',
    message: /количество входных файлов/i,
  });
}
for (const length of [2, 10]) {
  const inputs = elevenFiles.slice(0, length);
  const result = distribute(inputs, 2);
  for (const [index, group] of result.entries()) {
    const names = inputs.filter((_, i) => i % 2 === index).map((file) => file.name);
    assert.deepEqual(group, { files: names, size: length / 2 });
  }
  assert.equal(result.length, 2);
}
console.log('OK: 1 и 11 файлов отклонены, 2 и 10 полностью распределены по двум пакетам');
