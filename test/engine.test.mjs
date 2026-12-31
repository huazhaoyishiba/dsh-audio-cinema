import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinema, pickQuality, trackKey } from '../src/engine.mjs';
import { STREAM_PREFIX, INVOCATIONS } from '../src/protocol.mjs';

const demoSource = {
  format: 'audiocinema-source',
  version: 1,
  id: 'demo',
  name: '演示音源',
  providers: [{ id: 'demo', name: '演示平台' }],
  qualitys: ['128k', '320k'],
  qualityMap: { '128k': 128, '320k': 320 },
  search: {
    url: 'https://api.demo.test/search?q={{keyword|url}}&page={{page}}&limit={{limit}}&provider={{provider}}',
    list: 'data.list',
    map: { id: 'id', title: 'name', artist: 'artist.0.name', album: 'album.name', cover: 'cover', duration: 'duration' },
  },
  url: {
    url: 'https://api.demo.test/url?id={{id}}&br={{br}}',
    result: 'data.url',
    mediaHeaders: { Referer: 'https://demo.test/' },
  },
  lyric: { url: 'https://api.demo.test/lyric?id={{id}}', result: 'data.lyric' },
};

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

function makeFetch(log = []) {
  return async (url, options = {}) => {
    const href = String(url);
    log.push({ url: href, options });
    if (href.startsWith('https://api.demo.test/search')) {
      return json({
        data: {
          list: [
            { id: 't1', name: 'Song One', artist: [{ name: 'Ann' }], album: { name: 'Alb' }, cover: '/img/1.jpg', duration: 215 },
            { id: 't2', name: 'Song Two', artist: [{ name: 'Bob' }], duration: '03:20' },
            { id: '', name: 'bad item' },
          ],
        },
      });
    }
    if (href.startsWith('https://api.demo.test/url')) return json({ data: { url: 'https://media.demo.test/song.mp3' } });
    if (href.startsWith('https://api.demo.test/lyric')) return json({ data: { lyric: '[00:01.00]Hello\n[00:02.00]World' } });
    if (href === 'https://config.demo.test/source.json') {
      return new Response(JSON.stringify(demoSource), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (href === 'https://media.demo.test/song.mp3') {
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 206,
        headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-3/100', 'content-length': '4', 'accept-ranges': 'bytes' },
      });
    }
    throw new Error(`unexpected fetch: ${href}`);
  };
}

function memoryStore(initial = null) {
  let value = initial;
  return { load: () => value, save: async (next) => { value = next; }, raw: () => value };
}

test('pickQuality 选择最接近的可用音质', () => {
  assert.equal(pickQuality('320k', ['128k', '320k']), '320k');
  assert.equal(pickQuality('flac', ['128k', '320k']), '320k');
  assert.equal(pickQuality('128k', ['flac', '320k']), '320k');
});

test('引擎默认没有任何内置音源，并能完整走通导入→搜索→解析→代理→歌词', async () => {
  const log = [];
  const store = memoryStore();
  const engine = createCinema({ load: store.load, save: store.save, fetchImpl: makeFetch(log), now: () => 1000 });

  const initial = await engine.state();
  assert.equal(initial.sources.length, 0);
  assert.equal(initial.activeSourceId, null);

  const afterImport = await engine.dispatch({ type: 'source.import', input: { text: JSON.stringify(demoSource) } });
  assert.equal(afterImport.sources.length, 1);
  assert.equal(afterImport.activeSourceId, 'demo');
  assert.equal(afterImport.sources[0].origin.type, 'text');
  assert.deepEqual(afterImport.sources[0].providers, [{ id: 'demo', name: '演示平台' }]);

  const result = await engine.search({ keyword: '周杰伦', page: 1, limit: 30 });
  assert.equal(result.tracks.length, 2);
  const [first, second] = result.tracks;
  assert.equal(first.title, 'Song One');
  assert.equal(first.artist, 'Ann');
  assert.equal(first.album, 'Alb');
  assert.equal(first.cover, 'https://api.demo.test/img/1.jpg');
  assert.equal(first.duration, 215);
  assert.equal(first.sourceId, 'demo');
  assert.equal(first.provider, 'demo');
  assert.equal(second.artist, 'Bob');
  assert.equal(second.duration, 200);
  const searchCall = log.find((item) => item.url.startsWith('https://api.demo.test/search'));
  assert.match(searchCall.url, /q=%E5%91%A8%E6%9D%B0%E4%BC%A6/);
  assert.match(searchCall.url, /limit=30/);

  const updated = await engine.dispatch({ type: 'settings.update', settings: { quality: '320k' } });
  assert.equal(updated.settings.quality, '320k');

  const resolved = await engine.resolveUrl({ track: first });
  assert.equal(resolved.quality, '320k');
  assert.equal(resolved.proxied, true);
  assert.ok(resolved.url.startsWith(STREAM_PREFIX));
  const urlCall = log.find((item) => item.url.startsWith('https://api.demo.test/url'));
  assert.match(urlCall.url, /id=t1&br=320/);

  const ticket = resolved.url.slice(STREAM_PREFIX.length);
  const proxied = await engine.proxy(ticket, { range: 'bytes=0-3' });
  assert.equal(proxied.status, 206);
  assert.equal(proxied.headers['Content-Type'], 'audio/mpeg');
  assert.equal(proxied.headers['Content-Range'], 'bytes 0-3/100');
  assert.equal(proxied.headers['Content-Length'], '4');
  const mediaCall = log.find((item) => item.url === 'https://media.demo.test/song.mp3');
  assert.equal(mediaCall.options.headers.Range, 'bytes=0-3');
  assert.equal(mediaCall.options.headers.Referer, 'https://demo.test/');

  const lyric = await engine.lyric({ track: first });
  assert.match(lyric.lyric, /Hello/);
});

test('引擎：导入地址、校验拦截、移除音源、收藏与历史', async () => {
  const log = [];
  const store = memoryStore();
  const engine = createCinema({ load: store.load, save: store.save, fetchImpl: makeFetch(log), now: () => 1000 });
  await engine.state();

  const imported = await engine.dispatch({ type: 'source.import', input: { url: 'https://config.demo.test/source.json' } });
  assert.equal(imported.activeSourceId, 'demo');
  assert.deepEqual(imported.sources[0].origin, { type: 'url', url: 'https://config.demo.test/source.json' });

  await assert.rejects(engine.dispatch({ type: 'source.import', input: { text: 'not json' } }), /导入失败/);
  await assert.rejects(engine.dispatch({ type: 'source.remove', id: 'builtin-archive' }), /音源不存在/);
  await assert.rejects(engine.dispatch({ type: 'source.setActive', id: 'nope' }), /音源不存在/);
  await assert.rejects(engine.dispatch({ type: 'settings.update', settings: { quality: 'flac' } }), /不支持音质/);
  await assert.rejects(engine.dispatch({ type: 'settings.update', settings: {} }), /设置内容为空/);
  await assert.rejects(engine.search({ keyword: '' }), /搜索关键词无效/);

  const track = { id: 'x1', title: '夜曲', artist: '周杰伦', sourceId: 'demo', provider: 'demo' };
  let snap = await engine.dispatch({ type: 'favorite.toggle', track });
  assert.equal(snap.favorites.length, 1);
  snap = await engine.dispatch({ type: 'favorite.toggle', track });
  assert.equal(snap.favorites.length, 0);

  snap = await engine.dispatch({ type: 'history.add', track });
  snap = await engine.dispatch({ type: 'history.add', track: { ...track, title: '夜曲 (Live)' } });
  assert.equal(snap.history.length, 1);
  assert.equal(snap.history[0].title, '夜曲 (Live)');
  snap = await engine.dispatch({ type: 'history.clear' });
  assert.equal(snap.history.length, 0);

  const removed = await engine.dispatch({ type: 'source.remove', id: 'demo' });
  assert.equal(removed.sources.length, 0);
  assert.equal(removed.activeSourceId, null);
  assert.equal(trackKey({ provider: 'demo', id: '1' }), 'demo|1');
});

test('引擎：旧存储里的内置档案馆音源会被迁移剔除，只剩用户自己的音源', async () => {
  const legacyArchive = { config: { id: 'builtin-archive', builtin: 'archive', name: '互联网档案馆 · 开放音乐', providers: [{ id: 'archive', name: '互联网档案馆' }], qualitys: ['128k'] }, origin: { type: 'builtin' }, importedAt: null };
  const store = memoryStore({ schemaVersion: 1, sources: [legacyArchive], activeSourceId: 'builtin-archive', settings: { quality: '128k', volume: 0.8, playMode: 'list' }, favorites: [], history: [] });
  const engine = createCinema({ load: store.load, save: store.save, fetchImpl: makeFetch([]) });
  const onlyLegacy = await engine.state();
  assert.equal(onlyLegacy.sources.length, 0);
  assert.equal(onlyLegacy.activeSourceId, null);

  const store2 = memoryStore({ schemaVersion: 1, sources: [legacyArchive, { config: demoSource, origin: { type: 'text' }, importedAt: 1 }], activeSourceId: 'builtin-archive', settings: { quality: '320k', volume: 0.8, playMode: 'list' }, favorites: [], history: [] });
  const engine2 = createCinema({ load: store2.load, save: store2.save, fetchImpl: makeFetch([]) });
  const migrated = await engine2.state();
  assert.deepEqual(migrated.sources.map((item) => item.id), ['demo']);
  assert.equal(migrated.activeSourceId, 'demo');
  assert.equal(migrated.sources[0].builtin, undefined);
});

test('引擎：没有可用音源时，搜索/解析/歌词给出可读错误', async () => {
  const log = [];
  const engine = createCinema({ load: () => null, save: async () => {}, fetchImpl: makeFetch(log), now: () => 5000 });
  await assert.rejects(engine.search({ keyword: 'jazz' }), /还没有可用的音源/);
  await assert.rejects(engine.resolveUrl({ track: { id: 'x', title: 'x', provider: 'archive' } }), /还没有可用的音源/);
  const lyric = await engine.lyric({ track: { id: 'x', title: 'x', provider: 'archive' } });
  assert.equal(lyric.lyric, null);
  assert.match(lyric.error, /还没有可用的音源/);
  assert.equal(log.length, 0, '没有任何出站请求');
});

test('引擎：失效票据与上游失败返回可读错误', async () => {
  let clock = 1000;
  const fetchImpl = async (url) => {
    if (String(url).includes('/url')) return json({ data: { url: 'https://media.demo.test/song.mp3' } });
    if (String(url) === 'https://media.demo.test/song.mp3') return new Response('gone', { status: 404 });
    throw new Error('offline');
  };
  const engine = createCinema({ load: () => null, save: async () => {}, fetchImpl, now: () => clock, streamTtlMs: 100 });
  await engine.state();
  await engine.dispatch({ type: 'source.import', input: { text: JSON.stringify(demoSource) } });
  const track = { id: 't1', title: 'Song', sourceId: 'demo', provider: 'demo' };

  const resolved = await engine.resolveUrl({ track });
  const ticket = resolved.url.slice(STREAM_PREFIX.length);
  const missing = await engine.proxy(ticket, {});
  assert.equal(missing.status, 404);
  clock += 1000;
  const expired = await engine.proxy(ticket, {});
  assert.match(expired.body, /播放凭证已失效/);

  const resolved2 = await engine.resolveUrl({ track });
  const failed = await engine.proxy(resolved2.url.slice(STREAM_PREFIX.length), {});
  assert.equal(failed.status, 404);
  assert.match(failed.body, /不存在或已下架/);

  const lyrics = await engine.lyric({ track });
  assert.equal(lyrics.lyric, null);
  assert.ok(lyrics.error);
});

test('引擎：音源备份保留完整配置与来源，并能在新实例中恢复', async () => {
  const sourceEngine = createCinema({ load: () => null, save: async () => {}, fetchImpl: makeFetch(), now: () => 1000 });
  await assert.rejects(() => sourceEngine.exportSources(), /还没有可导出的音源/);
  await sourceEngine.dispatch({ type: 'source.import', input: { url: 'https://config.demo.test/source.json' } });
  const backup = await sourceEngine.exportSources();
  assert.equal(backup.format, 'audiocinema-music-backup');
  assert.equal(backup.version, 1);
  assert.equal(backup.exportedAt, new Date(1000).toISOString());
  assert.equal(backup.activeSourceId, 'demo');
  assert.equal(backup.sources.length, 1);
  assert.equal(backup.sources[0].kind, 'config');
  assert.deepEqual(backup.sources[0].config.url.mediaHeaders, { Referer: 'https://demo.test/' });
  assert.deepEqual(backup.sources[0].config.search.map, demoSource.search.map);
  assert.deepEqual(backup.sources[0].origin, { type: 'url', url: 'https://config.demo.test/source.json' });

  const targetStore = memoryStore();
  const targetEngine = createCinema({ load: targetStore.load, save: targetStore.save, fetchImpl: makeFetch(), now: () => 2000 });
  const restored = await targetEngine.dispatch({ type: 'source.import', input: { text: JSON.stringify(backup) } });
  assert.equal(restored.activeSourceId, 'demo');
  assert.equal(restored.sources.length, 1);
  assert.equal(restored.sources[0].id, 'demo');
  assert.deepEqual(restored.sources[0].providers, [{ id: 'demo', name: '演示平台' }]);
  assert.deepEqual(restored.sources[0].qualitys, ['128k', '320k']);
  assert.equal(restored.sources[0].origin.type, 'url');
  const reexported = await targetEngine.exportSources();
  assert.deepEqual(reexported.sources[0].config, backup.sources[0].config);

  // 再导入是更新而不是重复追加
  const again = await targetEngine.dispatch({ type: 'source.import', input: { text: JSON.stringify(backup) } });
  assert.equal(again.sources.length, 1);
  // 备份中的当前音源不存在时，回退到最后一个导入项
  const fallbackStore = memoryStore();
  const fallbackEngine = createCinema({ load: fallbackStore.load, save: fallbackStore.save, fetchImpl: makeFetch(), now: () => 3000 });
  const fallback = await fallbackEngine.dispatch({ type: 'source.import', input: { text: JSON.stringify({ ...backup, activeSourceId: 'missing' }) } });
  assert.equal(fallback.activeSourceId, 'demo');
});

test('引擎：拒绝损坏或空音源备份，不污染已有数据', async () => {
  const store = memoryStore();
  const engine = createCinema({ load: store.load, save: store.save, fetchImpl: makeFetch(), now: () => 1000 });
  await engine.dispatch({ type: 'source.import', input: { text: JSON.stringify(demoSource) } });
  await assert.rejects(() => engine.dispatch({ type: 'source.import', input: { text: JSON.stringify({ format: 'audiocinema-music-backup', version: 1, sources: [] }) } }), /没有可导入的音源/);
  await assert.rejects(() => engine.dispatch({ type: 'source.import', input: { text: JSON.stringify({ format: 'audiocinema-music-backup', version: 1, sources: [{ kind: 'config', config: demoSource }, { kind: 'config', config: demoSource }] }) } }), /音源 id 重复/);
  await assert.rejects(() => engine.dispatch({ type: 'source.import', input: { text: JSON.stringify({ format: 'audiocinema-music-backup', version: 1, sources: [{ kind: 'config', config: { ...demoSource, format: 'wrong' } }] }) } }), /导入失败/);
  const state = await engine.state();
  assert.equal(state.sources.length, 1);
  assert.equal(state.sources[0].id, 'demo');
});

test('引擎：音频主链路连接被重置时改走直连兜底并透传 Range', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('/url')) return json({ data: { url: 'https://media.demo.test/song.mp3' } });
    if (String(url) === 'https://media.demo.test/song.mp3') {
      const error = new TypeError('fetch failed');
      error.cause = { code: 'ECONNRESET' };
      throw error;
    }
    throw new Error(`unexpected ${url}`);
  };
  const directCalls = [];
  const directFetch = async (url, init) => {
    directCalls.push({ url, method: init.method, range: init.headers.Range });
    return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x04]), {
      status: 206,
      headers: { 'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 0-3/100', 'Content-Length': '4' },
    });
  };
  const engine = createCinema({ load: () => null, save: async () => {}, fetchImpl, directFetch, now: () => 1000 });
  await engine.state();
  await engine.dispatch({ type: 'source.import', input: { text: JSON.stringify(demoSource) } });
  const track = { id: 't1', title: 'Song', sourceId: 'demo', provider: 'demo' };
  const resolved = await engine.resolveUrl({ track });
  const proxied = await engine.proxy(resolved.url.slice(STREAM_PREFIX.length), { range: 'bytes=0-3' });
  assert.equal(proxied.status, 206);
  assert.equal(proxied.headers['Content-Type'], 'audio/mpeg');
  assert.equal(proxied.headers['Content-Range'], 'bytes 0-3/100');
  assert.equal(proxied.headers['Cache-Control'], 'no-store');
  const bytes = [...new Uint8Array(await new Response(proxied.body).arrayBuffer())];
  assert.deepEqual(bytes, [0x49, 0x44, 0x33, 0x04]);
  assert.deepEqual(directCalls, [{ url: 'https://media.demo.test/song.mp3', method: 'GET', range: 'bytes=0-3' }]);

  // 直连兜底也失败时仍然返回可读的 502。
  const failingDirect = async () => { throw new Error('direct offline'); };
  const engine2 = createCinema({ load: () => null, save: async () => {}, fetchImpl, directFetch: failingDirect, now: () => 1000 });
  await engine2.state();
  await engine2.dispatch({ type: 'source.import', input: { text: JSON.stringify(demoSource) } });
  const resolved2 = await engine2.resolveUrl({ track });
  const failed = await engine2.proxy(resolved2.url.slice(STREAM_PREFIX.length), {});
  assert.equal(failed.status, 502);
  assert.match(failed.body, /音频上游连接失败/);
});

test('分类歌单与曲目分页通过 RPC 校验，歌单详情使用当前 LX 音源', async () => {
  const state = {
    schemaVersion: 1, activeSourceId: 'lx-test',
    sources: [{ config: { id: 'lx-test', name: '测试', kind: 'lx', providers: [{ id: 'kw', name: 'kw' }], qualitys: ['128k'] } }],
    favorites: [], history: [], settings: {},
  };
  const fetchImpl = async (url) => {
    const { hostname, searchParams } = new URL(url);
    if (hostname === 'wapi.kuwo.cn') {
      assert.equal(searchParams.get('id'), '366');
      assert.equal(searchParams.get('pn'), '0');
      const entry = { id: '123', name: '跑步歌单', uname: '用户', total: '61', listencnt: '456' };
      return Response.json({ data: { data: [entry, entry, null], total: 1 } });
    }
    assert.equal(hostname, 'nplserver.kuwo.cn');
    assert.equal(searchParams.get('pid'), '123');
    assert.equal(searchParams.get('pn'), '1');
    return Response.json({ total: 61, musiclist: [{ id: '987', name: '测试歌曲', artist: '歌手', duration: '205' }] });
  };
  const engine = createCinema({ load: () => state, save: async () => {}, fetchImpl });
  const call = async (method, input) => {
    const rpc = INVOCATIONS.find((entry) => entry.method === method);
    return rpc.result.schema.parse(await engine[method](rpc.parameters[0].codec.schema.parse(input)));
  };
  const lists = await call('playlists', { id: '366', provider: 'kw' });
  assert.deepEqual(lists, {
    items: [{ id: '123', name: '跑步歌单', creator: '用户', total: 61, plays: 456, cover: '' }],
    page: 1, hasMore: false, total: 1,
  });
  const snapshot = await engine.state();
  const kwCapability = snapshot.platforms.find((platform) => platform.id === 'kw');
  assert.ok(kwCapability?.playlists?.groups.some((group) => group.tags.some((tag) => tag.id === '366' && tag.name === '运动')));
  assert.deepEqual(kwCapability.playlists.sorts.map((sort) => sort.id), ['hot', 'new']);
  assert.equal(kwCapability.playlists.defaultSort, 'new');
  await assert.rejects(engine.playlists({ id: '366', provider: 'tx' }), /平台暂不支持分类歌单/);
  const txState = {
    schemaVersion: 1, activeSourceId: 'lx-tx',
    sources: [{ config: { id: 'lx-tx', name: '测试', kind: 'lx', providers: [{ id: 'tx', name: 'tx' }], qualitys: ['128k'] } }],
    favorites: [], history: [], settings: {},
  };
  const txEngine = createCinema({ load: () => txState, save: async () => {}, fetchImpl });
  await assert.rejects(txEngine.playlists({ id: '366', provider: 'kw' }), /请切换到支持该平台的 LX 音源/);
  await assert.rejects(txEngine.playlistTracks({ id: '123', page: 1, provider: 'kw' }), /请切换到支持该平台的 LX 音源/);
  const page = await call('playlistTracks', { id: lists.items[0].id, page: 2, provider: 'kw' });
  assert.equal(page.tracks[0].id, 'kw:987');
  assert.equal(page.tracks[0].sourceId, 'lx-test');
  assert.equal(page.tracks[0].duration, 205);
  assert.equal(page.hasMore, true);
  await assert.rejects(engine.playlists({ id: '1&pn=3' }), /编号无效/);
  await assert.rejects(engine.playlistTracks({ id: '123', page: 0 }), /页码无效/);
});

test('独立音源同编号歌曲分开收藏，LX 同平台跨脚本保持同一身份', async () => {
  const engine = createCinema({ load: () => null, save: () => {} });
  for (const sourceId of ['a', 'b']) {
    const track = { sourceId, provider: 'demo', id: '1', title: sourceId };
    await engine.dispatch({ type: 'favorite.toggle', track });
    await engine.dispatch({ type: 'history.add', track });
  }
  const state = await engine.state();
  assert.equal(state.favorites.length, 2);
  assert.equal(state.history.length, 2);
  const lx = { sourceKind: 'lx', provider: 'kw', id: 'kw:1' };
  assert.equal(trackKey({ ...lx, sourceId: 'a' }), trackKey({ ...lx, sourceId: 'b' }));
});

test('累计音源上限在保存前校验，满额允许替换', async () => {
  let saved;
  const engine = createCinema({ load: () => null, save: value => { saved = value; } });
  const add = (start, count) => engine.dispatch({ type: 'source.import', input: {
    text: JSON.stringify(Array.from({ length: count }, (_, i) => ({ ...demoSource, id: 's' + (start + i) }))),
  } });
  for (let i = 0; i < 100; i += 20) await add(i, 20);
  await add(0, 1);
  const before = saved;
  await assert.rejects(add(99, 2), /上限/);
  assert.equal(saved, before);
  assert.equal((await engine.exportSources()).sources.length, 100);
});
