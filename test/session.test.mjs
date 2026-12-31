import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession, lifetime, refreshRows } from '../src/session/store.mjs';

test('会话缓存超时保留旧数据，仅偏好可跨实例恢复，按域清理并限制容量', () => {
  let raw, now = 0;
  const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
  const store = createSession(storage, () => now);
  store.remember('surface', 'film');
  store.save('film:search', '临时关键词', lifetime.search);
  store.move('film:search', 120);
  assert.ok(store.fresh('film:search'));
  now += lifetime.search;
  assert.equal(store.fresh('film:search'), false);
  assert.equal(store.read('film:search'), '临时关键词');
  const next = createSession(storage);
  assert.equal(next.pref('surface'), 'film');
  assert.equal(next.read('film:search'), undefined);
  assert.equal(next.scroll('film:search'), 0);
  store.save('music:home', 42);
  store.clear('film:');
  assert.equal(store.scroll('film:search'), 0);
  assert.equal(store.read('music:home'), 42);
  for (let i = 0; i < 30; i++) store.save('music:' + i, i);
  assert.equal(store.read('music:home'), undefined);
  assert.deepEqual(refreshRows([{ id: 2 }, { id: 1 }], [{ id: 1, name: '新' }]), [{ id: 2 }, { id: 1, name: '新' }]);
});

test('请求复用，清理后迟到的旧响应不干扰新请求，失败允许重试', async () => {
  const store = createSession();
  const gate = Promise.withResolvers();
  const first = store.request('film:1', () => 1);
  assert.equal(first, store.request('film:1', () => 2));
  store.clear('film:');
  const second = store.request('film:1', () => gate.promise);
  assert.equal(await first, 1);
  assert.equal(store.request('film:1', () => 3), second);
  gate.reject(new Error('离线'));
  await assert.rejects(second, /离线/);
  assert.equal(await store.request('film:1', () => 4), 4);
});
