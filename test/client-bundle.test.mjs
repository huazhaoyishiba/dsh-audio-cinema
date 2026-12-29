import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// 在浏览器里，宿主先提供 React，再执行工厂；这里用同样的顺序验证构建产物。
// 回归：UI 模块曾在 client.cjs 的 const React 初始化前引用 React，导致真实宿主
// 报 "Cannot access 'React' before initialization"；server-only 冒烟发现不了。
test('客户端工厂可由宿主初始化，React 只由宿主提供一次', () => {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
  let descriptor;
  const sandbox = {
    window: { __ModuleLoader__: { load(value) { descriptor = value; } } },
  };
  vm.runInNewContext(source, sandbox, { filename: 'client.js' });
  assert.equal(descriptor?.id, 'dsh-audio-cinema');
  let reactRequires = 0;
  const fakeReact = {
    createElement() { return {}; },
    useState() { return [null, () => {}]; },
    useEffect() {},
    memo(component) { return component; },
  };
  const exports = descriptor.factory((name) => {
    assert.equal(name, 'react');
    reactRequires += 1;
    return fakeReact;
  });
  assert.equal(reactRequires, 1);
  assert.deepEqual([...exports.inject], ['slots', 'layout', 'remote']);
  assert.equal(typeof exports.apply, 'function');
});
