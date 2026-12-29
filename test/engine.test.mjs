import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinema, pickQuality, trackKey } from '../src/engine.mjs';
import { STREAM_PREFIX } from '../src/protocol.mjs';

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
