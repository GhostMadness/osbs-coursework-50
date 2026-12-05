import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { zipSync } from 'fflate';
import { distribute } from './distribute.mjs';

// Each job arrives once over the private IPC channel opened by worker.mjs.
process.once('disconnect', () => process.exit(1));
process.once('message', async ({ dir, inputs, params, testDelay }) => {
  try {
    if (testDelay) await delay(testDelay);
    const stage = path.join(dir, 'staging');
    await mkdir(stage);
    // Use input numbers as identities even when display names coincide.
    const groups = distribute(inputs.map(f => ({ name: f.index, size: f.size })), params.packages);
    const packages = [];
    for (const [i, group] of groups.entries()) {
      const archive = 'package-' + (i + 1) + '.zip';
      const entries = Object.create(null), files = [];
      for (const index of group.files) {
        const input = inputs[index - 1];
        const content = await readFile(path.join(dir, input.stored));
        if (content.length !== input.size) throw new Error('Размер входа изменился');
        const entry = 'file-' + String(index).padStart(2, '0') + '.bin';
        entries[entry] = content;
        files.push({ index, name: input.name, entry, size: input.size });
      }
      await writeFile(path.join(stage, archive), zipSync(entries, { level: 0 }));
      packages.push({ number: i + 1, archive, files, size: group.size });
    }
    const sizes = packages.map(group => group.size);
    const report = { packages, sizes, imbalance: Math.max(...sizes) - Math.min(...sizes) };
    await writeFile(path.join(stage, 'distribution.json'), JSON.stringify(report, null, 2) + '\n');
    const artifacts = [];
    for (const name of ['distribution.json', ...packages.map(group => group.archive)]) {
      artifacts.push({ name, size: (await stat(path.join(stage, name))).size });
    }
    process.send({ artifacts }, () => process.exit(0));
  } catch (error) {
    process.send({ message: error.message }, () => process.exit(1));
  }
});
