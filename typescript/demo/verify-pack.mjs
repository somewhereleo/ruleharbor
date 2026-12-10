import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = mkdtempSync(join(tmpdir(), 'ruleharbor-consumer-'));

try {
  const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', directory],
    { cwd: root, encoding: 'utf8' }));
  const files = new Set(pack.files.map(file => file.path));
  for (const extension of ['js', 'cjs', 'd.ts', 'd.cts']) assert.ok(files.has(`dist/index.${extension}`));
  for (const name of files) assert.match(name, /^(dist\/|README\.md$|LICENSE$|CHANGELOG\.md$|package\.json$)/);
  writeFileSync(join(directory, 'package.json'), '{"private":true}\n');
  execFileSync('npm', ['install', '--offline', '--no-audit', '--no-fund', `./${pack.filename}`], { cwd: directory });
  for (const filename of ['consumer.mts', 'consumer.cts', 'integration.mjs']) {
    copyFileSync(new URL(filename, import.meta.url), join(directory, filename));
  }
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'),
    '--noEmit', '--strict', '--exactOptionalPropertyTypes', '--target', 'ES2022',
    '--module', 'NodeNext', 'consumer.mts', 'consumer.cts',
  ], { cwd: directory, stdio: 'inherit' });
  execFileSync(process.execPath, ['integration.mjs'], { cwd: directory, stdio: 'inherit' });
  console.log('Packed files and TypeScript consumers passed.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
