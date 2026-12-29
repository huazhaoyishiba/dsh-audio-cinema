import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinema } from '../src/engine.mjs';
import { matchScore } from '../src/music/lx-playback.mjs';
import { parseResolveResult, parseResolveInput, STREAM_PREFIX } from '../src/protocol.mjs';

const script = `/** @name 离线换源测试 */
const { on, send, request, EVENT_NAMES } = globalThis.lx
on(EVENT_NAMES.request, ({ source, info }) => new Promise((resolve, reject) => {
  request("https://resolve.test/" + source + "/" + info.musicInfo.songmid + "/" + info.type, {}, (err, res) => {
    if (err) reject(err)
    else if (res.statusCode !== 200) reject(new Error(res.body.msg))
    else resolve(res.body.url)
  })
}))
send(EVENT_NAMES.inited, { sources: {
  kw: { type: "music", actions: ["musicUrl"], qualitys: ["128k", "320k"] },
  kg: { type: "music", actions: ["musicUrl"], qualitys: ["128k"] },
} })`;

const track = {
  id: 'kw:original', provider: 'kw', title: '示例曲目', artist: '甲、乙', duration: 235, album: '测试专辑',
  raw: { songmid: 'original', types: [{ type: '128k' }, { type: '320k' }] },
};
const item = {
  OriSongName: track.title, Singers: [{ name: '乙' }, { name: '甲' }], AlbumName: track.album,
  Duration: 235, FileHash: 'kg-id', FileSize: 1024, Audioid: 'match',
};

async function setup(t) {
  const state = { now: 1000, status: 404, fallbackStatus: 200, calls: [], items: [item] };
  const fetchImpl = async url => {
    const u = new URL(url);
    state.calls.push(u.pathname);
    switch (u.hostname) {
      case 'resolve.test': {
        const status = u.pathname.startsWith('/kw/') ? state.status : state.fallbackStatus;
        if (status !== 200) return new Response('Not Found', { status });
        return Response.json({ url: 'https://mock.test/audio?private=secret' });
      }
      case 'songsearch.kugou.com':
        assert.equal(u.searchParams.get('keyword'), '示例曲目 甲、乙');
        return Response.json({ error_code: 0, data: { lists: state.items } });
      case 'mock.test': return new Response(null, { status: 403 });
      default: throw new Error('意外的请求');
    }
  };
  const engine = createCinema({ load: () => null, save() {}, fetchImpl, now: () => state.now, streamTtlMs: 5000 });
  t.after(() => engine.dispose());
  const add = () => engine.dispatch({ type: 'source.import', input: { text: script } });
  const snapshot = await add();
  const resolve = (extra = {}) => engine.resolveUrl(parseResolveInput({ track: { ...track, sourceId: snapshot.activeSourceId }, ...extra }));
  return { state, engine, resolve, add };
}

test('同曲匹配处理歌手排序与时长容差，排除同名、翻唱、伴奏和不同版本', () => {
  const score = patch => matchScore(track, { ...track, ...patch });
  assert.ok(score({ artist: '乙 & 甲', duration: 240 }) >= 0);
  assert.ok(score({}) > score({ duration: 239 }));
  assert.equal(score({ duration: 241 }), -1);
  assert.equal(score({ artist: '丙' }), -1);
  for (const suffix of [' (Live)', '伴奏', '（Remix）', '翻唱版']) assert.equal(score({ title: track.title + suffix }), -1);
});

test('首选平台 404 时选择同一首歌，真实平台和质量随票据返回，缓存复用且隐藏上游地址', async t => {
  const { state, resolve, engine } = await setup(t);
  state.items.unshift({ ...item, Audioid: 'different', OriSongName: '示例曲目 Live' });
  const a = parseResolveResult(await resolve({ quality: '320k' }));
  assert.equal(a.provider, 'kg');
  assert.equal(a.quality, '128k');
  assert.deepEqual(state.calls, ['/kw/original/320k', '/song_search_v2', '/kg/match/128k']);
  const b = parseResolveResult(await resolve({ quality: '320k' }));
  assert.equal(b.cached, true);
  assert.notEqual(b.url, a.url);
  assert.equal(state.calls.length, 3);
  assert.doesNotMatch(JSON.stringify([a, b, await engine.state()]), /mock.test|secret/);
  assert.equal((await engine.proxy(b.url.slice(STREAM_PREFIX.length))).status, 502);
  assert.equal((await resolve({ quality: '320k' })).cached, false);
  assert.equal(state.calls.filter(path => path.startsWith('/kg/')).length, 2);
});

test('并发合并、按音质隔离、过期、主动刷新和重导入使缓存失效', async t => {
  const { state, resolve, add } = await setup(t);
  state.status = 200;
  await Promise.all([resolve(), resolve()]);
  assert.equal(state.calls.length, 1);
  await resolve({ quality: '320k' });
  assert.equal(state.calls.length, 2);
  assert.equal((await resolve()).cached, true);
  assert.equal((await resolve({ refresh: true })).cached, false);
  state.now += 5001;
  assert.equal((await resolve()).cached, false);
  await add();
  assert.equal((await resolve()).cached, false);
  assert.equal(state.calls.length, 5);
});

test('脚本吞掉错误详情时保留 HTTP 状态，全部失败不缓存，429 不再换源', async t => {
  const { state, resolve } = await setup(t);
  state.fallbackStatus = 503;
  await assert.rejects(resolve(), /酷我音乐 HTTP 404.*酷狗音乐 HTTP 503/);
  state.calls.length = 0;
  state.status = 429;
  await assert.rejects(resolve(), err => err.status === 429 && /频繁/.test(err.message));
  assert.deepEqual(state.calls, ['/kw/original/128k']);
});

test('逐平台检查禁用换源，不将备用平台的缓存记作原平台成功', async t => {
  const { state, engine, resolve } = await setup(t);
  assert.equal((await resolve()).provider, 'kg');
  state.calls.length = 0;
  await assert.rejects(engine.resolveUrl({ track, refresh: true }, { allowToggleSource: false }), /HTTP 404/);
  assert.deepEqual(state.calls, ['/kw/original/128k']);
});

test('同一脚本并发处理两首歌曲，各自的 HTTP 状态互相隔离', async t => {
  const { state, engine } = await setup(t);
  state.fallbackStatus = 503;
  const results = await Promise.allSettled(['kw', 'kg'].map(provider =>
    engine.resolveUrl({ track: { ...track, provider } }, { allowToggleSource: false })));
  assert.match(results[0].reason.message, /酷我音乐 HTTP 404/);
  assert.match(results[1].reason.message, /酷狗音乐 HTTP 503/);
});

test('已有 LX 曲目跟随当前脚本，显式指定旧脚本时仍按旧来源解析', async t => {
  const { state, resolve, engine } = await setup(t);
  state.status = 200;
  const oldId = (await engine.state()).activeSourceId;
  const second = script.replace('离线换源测试', '第二个脚本').replace('resolve.test/', 'resolve.test/second/');
  await engine.dispatch({ type: 'source.import', input: { text: second } });
  await resolve();
  await resolve({ sourceId: oldId });
  assert.deepEqual(state.calls, ['/second/kw/original/128k', '/kw/original/128k']);
  await engine.dispatch({ type: 'source.remove', id: oldId });
  await resolve({ track: { ...track, sourceId: oldId, raw: { ...track.raw, source: 'kw' } } });
  assert.equal(state.calls.at(-1), '/second/kw/original/128k');
});
