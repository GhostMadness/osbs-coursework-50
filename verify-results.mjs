import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

export async function verifyResults(caseDir, output) {
  const json = async file => JSON.parse(await readFile(file, 'utf8'));
  const test = await json(path.join(caseDir, 'case.json'));
  const facts = (await json(path.join(caseDir, 'expected.json'))).facts;
  const receipt = await json(path.join(output, 'report.json'));
  assert.equal(receipt.outcome, 'transport_passed_semantic_review_required');
  const artifacts = new Map(receipt.downloads.map(a => [a.serverName, path.join(output, a.localName)]));
  const result = await json(artifacts.get('distribution.json'));
  assert.equal(artifacts.size, test.params.packages + 1);
  assert.deepEqual(result.sizes, facts.sizes);
  assert.deepEqual(result.packages.map(g => g.size), facts.sizes);
  assert.equal(result.imbalance, facts.imbalance);
  assert.deepEqual(result.packages.map(g => g.files.map(f => f.name)), facts.packages);
  const seen = new Set();
  for (const group of result.packages) {
    const entries = unzipSync(await readFile(artifacts.get(group.archive)));
    assert.deepEqual(Object.keys(entries).sort(), group.files.map(f => f.entry).sort());
    let size = 0;
    for (const f of group.files) {
      assert(!seen.has(f.index)); seen.add(f.index);
      assert.match(f.entry, /^file-\d{2}\.bin$/);
      const filename = path.resolve(caseDir, test.files[f.index - 1]);
      assert.equal(path.basename(filename), f.name);
      const original = await readFile(filename);
      assert.deepEqual(Buffer.from(entries[f.entry]), original);
      assert.equal(original.length, f.size);
      size += f.size;
    }
    assert.equal(size, group.size);
  }
  assert.equal(seen.size, test.files.length);
  return { id: receipt.jobId, sizes: result.sizes, imbalance: result.imbalance, filesChecked: seen.size };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await verifyResults(process.argv[2], process.argv[3]));
}
