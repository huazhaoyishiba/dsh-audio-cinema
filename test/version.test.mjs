import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkVersion, nextVersion, parseVersion } from '../scripts/version.mjs';

test('版本号解析与递增规则', () => {
  assert.deepEqual(parseVersion('0.3.1'), [0, 3, 1]);
  assert.equal(nextVersion('0.3.1', 'patch'), '0.3.2');
  assert.equal(nextVersion('0.3.9', 'patch'), '0.3.10');
  assert.equal(nextVersion('0.3.1', 'minor'), '0.4.0');
  assert.equal(nextVersion('0.3.1', 'major'), '1.0.0');
  assert.throws(() => nextVersion('0.3.1', 'build'), /未知的递增类型/);
  assert.throws(() => parseVersion('v0.3.1'), /版本号格式无效/);
  assert.throws(() => parseVersion('0.3'), /版本号格式无效/);
});

test('仓库版本文件与 CHANGELOG 顶部保持一致', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.equal(await checkVersion(), pkg.version);
});
