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

test('热门推荐：榜单分类走 kbangserver 一次取 20 首并补封面，接口失败时退回首页内嵌榜单', async () => {
  const calls = [];
  const state = {
    schemaVersion: 1,
    sources: [{
      config: { id: 'lx-test', name: '测试 LX', kind: 'lx', providers: [{ id: 'kw', name: '酷我音乐' }], qualitys: ['128k', '320k'] },
      origin: { type: 'script' },
    }],
    activeSourceId: 'lx-test',
    settings: { quality: '128k' },
    favorites: [],
    history: [],
  };
  const charts = [
    {
      id: '16', name: '酷我热歌榜',
      musicList: [
        { rid: 668801544, name: '慌啥子嘛(赵本山版)', artist: '赵本山', album: '慌啥子嘛 (赵本山版)', duration: 189, albumpic: 'http://img2.kuwo.cn/a.jpg', albumid: 1 },
        { rid: 193290598, name: '如愿', artist: '王菲', album: '如愿', duration: 265, pic: 'https://img1.kuwo.cn/b.jpg', albumid: 2 },
      ],
    },
    {
      id: '93', name: '酷我飙升榜',
      musicList: [
        { rid: 686208130, name: '天菩萨（我做错啥子嘛）(男版)', artist: '郭野大叔', album: '天菩萨', duration: 208, albumpic: 'https://img2.kuwo.cn/c.jpg', albumid: 3 },
      ],
    },
  ];
  const html = `<html><body><script>window.__NUXT__=${JSON.stringify({ data: [{ bang: charts }] })};</script></body></html>`;
  const hotList = Array.from({ length: 25 }, (_, i) => ({
    id: i === 0 ? '668801544' : String(700000 + i),
    name: i === 0 ? '慌啥子嘛(赵本山版)' : `热歌${i + 1}`,
    artist: i === 0 ? '赵本山' : `歌手${i + 1}`,
    album: i === 0 ? '慌啥子嘛 (赵本山版)' : `专辑${i + 1}`,
    albumid: String(100 + i),
    duration: i === 0 ? '46' : '30',
    song_duration: i === 0 ? '189' : String(200 + i),
  }));
  const risingList = [
    { id: '686208130', name: '天菩萨（我做错啥子嘛）(男版)', artist: '郭野大叔', album: '天菩萨', duration: '40', song_duration: '208', pic: 'https://img2.kuwo.cn/c.jpg' },
    { id: '686208131', name: '飙升第二', artist: '歌手乙', duration: '50', song_duration: '230' },
  ];
  let chartMode = 'ok';
  const fetchImpl = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href === 'https://www.kuwo.cn/') return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (href.startsWith('https://kbangserver.kuwo.cn/ksong.s?')) {
      if (chartMode === 'fail') throw new Error('榜单接口超时');
      const id = new URL(href).searchParams.get('id');
      if (id === '16') return new Response(JSON.stringify({ name: '酷我热歌榜', musiclist: hotList }), { status: 200 });
      if (id === '93') return new Response(JSON.stringify({ name: '酷我飙升榜', musiclist: risingList }), { status: 200 });
      return new Response('{}', { status: 200 });
    }
    const cover = /^http:\/\/artistpicserver\.kuwo\.cn\/pic\.web\?.*rid=(\d+)$/.exec(href);
    if (cover) return new Response(`https://img.kuwo.cn/star/albumcover/${cover[1]}.jpg`, { status: 200 });
    throw new Error('unexpected fetch: ' + href);
  };
  const engine = createCinema({ load: () => state, save: async () => {}, fetchImpl, timeoutMs: 3000, now: () => 1000 });
  const rec = await engine.recommend({ provider: 'kw' });
  assert.equal(rec.provider, 'kw');
  assert.equal(rec.category, '16');
  assert.deepEqual(rec.categories, [{ id: '16', name: '酷我热歌榜' }, { id: '93', name: '酷我飙升榜' }]);
  assert.equal(rec.tracks.length, 20);
  assert.equal(rec.tracks[19].id, 'kw:700019');
  assert.equal(rec.tracks[0].title, '慌啥子嘛(赵本山版)');
  assert.equal(rec.tracks[0].artist, '赵本山');
  assert.equal(rec.tracks[0].provider, 'kw');
  assert.equal(rec.tracks[0].id, 'kw:668801544');
  assert.equal(rec.tracks[0].duration, 189);
  assert.equal(rec.tracks[0].cover, 'https://img.kuwo.cn/star/albumcover/668801544.jpg');
  assert.deepEqual(rec.tracks[0].raw.types, [{ type: '128k' }, { type: '320k' }]);
  assert.ok(rec.tracks.every((track) => track.cover.startsWith('https://img.kuwo.cn/star/albumcover/')));
  const chartCall = calls.find((href) => href.startsWith('https://kbangserver.kuwo.cn/ksong.s?'));
  assert.ok(chartCall && chartCall.includes('id=16') && chartCall.includes('rn=20') && chartCall.includes('pn=0'));
  assert.equal(calls.length, 1 + 1 + 20);

  calls.length = 0;
  const rising = await engine.recommend({ provider: 'kw', category: '93' });
  assert.equal(rising.category, '93');
  assert.equal(rising.tracks.length, 2);
  assert.equal(rising.tracks[0].id, 'kw:686208130');
  assert.equal(rising.tracks[0].duration, 208);
  assert.equal(rising.tracks[0].cover, 'https://img2.kuwo.cn/c.jpg');
  assert.equal(rising.tracks[1].cover, 'https://img.kuwo.cn/star/albumcover/686208131.jpg');
  assert.equal(calls.filter((href) => href.includes('artistpicserver')).length, 1);
  assert.equal(rising.provider, 'kw');

  chartMode = 'fail';
  calls.length = 0;
  const fallback = await engine.recommend({ provider: 'kw', category: '未知分类' });
  assert.equal(fallback.category, '16');
  chartMode = 'fail';
  const degraded = await engine.recommend({ provider: 'kw', category: '93' });
  assert.equal(degraded.category, '93');
  assert.deepEqual(degraded.tracks.map((track) => track.id), ['kw:686208130']);
  assert.equal(degraded.tracks[0].cover, 'https://img2.kuwo.cn/c.jpg');
  assert.equal(degraded.tracks[0].duration, 208);
  assert.equal(calls.filter((href) => href.includes('kbangserver')).length, 2);
  assert.equal(calls.filter((href) => href.includes('artistpicserver')).length, 0);
});

test('热门推荐：酷我官方歌单按主题分组，默认每日推荐 20 首并支持合并多歌单去重', async () => {
  const calls = [];
  const state = {
    schemaVersion: 1,
    sources: [{
      config: { id: 'lx-test', name: '测试 LX', kind: 'lx', providers: [{ id: 'kw', name: '酷我音乐' }], qualitys: ['128k', '320k'] },
      origin: { type: 'script' },
    }],
    activeSourceId: 'lx-test',
    settings: { quality: '128k' },
    favorites: [],
    history: [],
  };
  const curate = [
    { id: 1082685104, name: '每日最新单曲推荐', total: 462, img: 'http://img2.kuwo.cn/daily.jpg' },
    { id: 3486842676, name: '抖音BGM', total: 100 },
    { id: 3462553614, name: '抖音热歌' },
    { id: 3387576633, name: '抖音爆款' },
    { id: 3707617078, name: '天赐的声音7' },
    { id: 3704293915, name: '金曲' },
    { id: 3394274010, name: '抖音国风' },
    { id: 3435299736, name: '英文BGM' },
  ];
  const dailySongs = Array.from({ length: 20 }, (_, i) => ({
    rid: 1000 + i, name: `每日歌曲${i + 1}`, artist: `歌手${i + 1}`, album: `专辑${i + 1}`, duration: 180 + i, pic: `https://img.kuwo.cn/${i}.jpg`,
  }));
  const playlists = {
    '1082685104': dailySongs,
    '3486842676': [{ rid: 201, name: '抖音A', artist: '甲', duration: 190 }, { rid: 202, name: '抖音B', artist: '乙', duration: 200, pic: 'https://img.kuwo.cn/202.jpg' }],
    '3462553614': [{ rid: 202, name: '抖音B', artist: '乙', duration: 200 }, { rid: 203, name: '抖音C', artist: '丙', duration: 210 }],
    '3387576633': [{ rid: 204, name: '抖音D', artist: '丁', duration: 220 }, { rid: 205, name: '抖音E', artist: '戊', duration: 230 }],
    '3707617078': [{ rid: 301, name: '综艺A', artist: '己', duration: 240 }],
    '3704293915': [{ rid: 302, name: '综艺B', artist: '庚', duration: 250 }],
    '3394274010': [{ rid: 401, name: '国风A', artist: '辛', duration: 260 }],
    '3435299736': [{ rid: 501, name: '英文A', artist: '壬', duration: 270 }],
  };
  const homeHtml = `<html><body><script>window.__NUXT__=${JSON.stringify({ data: [{
    bang: [{ id: 16, name: '酷我热歌榜', musicList: [{ rid: 888, name: '榜单歌曲', artist: '榜单歌手', duration: 188 }] }],
    playlist: { list: curate },
  }] })};</script></body></html>`;
  const fetchImpl = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href === 'https://www.kuwo.cn/') return new Response(homeHtml, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    const matched = /^https:\/\/www\.kuwo\.cn\/playlist_detail\/(\d+)$/.exec(href);
    if (matched && playlists[matched[1]]) {
      const musicList = playlists[matched[1]];
      const html = `<html><body><script>window.__NUXT__=${JSON.stringify({ data: [{ playListInfo: { id: Number(matched[1]), name: '歌单', total: musicList.length, musicList }, pageData: { pn: 1, rn: 20, total: musicList.length } }] })};</script></body></html>`;
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    throw new Error('unexpected fetch: ' + href);
  };
  const engine = createCinema({ load: () => state, save: async () => {}, fetchImpl, timeoutMs: 3000, now: () => 1000 });

  const rec = await engine.recommend({ provider: 'kw' });
  assert.equal(rec.provider, 'kw');
  assert.equal(rec.category, 'daily');
  assert.deepEqual(rec.categories.map((item) => item.id), ['daily', 'douyin-hot', 'variety', 'guofeng', 'english', '16']);
  assert.equal(rec.categories[0].name, '每日推荐');
  assert.equal(rec.tracks.length, 20);
  assert.equal(rec.tracks[0].id, 'kw:1000');
  assert.equal(rec.tracks[0].cover, 'https://img.kuwo.cn/0.jpg');
  assert.equal(rec.tracks[19].id, 'kw:1019');
  assert.deepEqual(calls, ['https://www.kuwo.cn/', 'https://www.kuwo.cn/playlist_detail/1082685104']);

  const hits = await engine.recommend({ provider: 'kw', category: 'douyin-hot' });
  assert.equal(hits.category, 'douyin-hot');
  assert.deepEqual(hits.tracks.map((track) => track.id), ['kw:201', 'kw:202', 'kw:203', 'kw:204', 'kw:205']);
  assert.equal(hits.tracks[1].cover, 'https://img.kuwo.cn/202.jpg');
  assert.deepEqual(calls.slice(2), [
    'https://www.kuwo.cn/', 'https://www.kuwo.cn/playlist_detail/3486842676',
    'https://www.kuwo.cn/playlist_detail/3462553614', 'https://www.kuwo.cn/playlist_detail/3387576633',
  ]);

  const variety = await engine.recommend({ provider: 'kw', category: 'variety' });
  assert.deepEqual(variety.tracks.map((track) => track.id), ['kw:301', 'kw:302']);

  const chart = await engine.recommend({ provider: 'kw', category: '16' });
  assert.deepEqual(chart.tracks.map((track) => track.id), ['kw:888']);
  const countBefore = calls.length;
  // 含一次榜单接口尝试（假 fetch 不支持而失败，退回首页内嵌的 8 首）。
  assert.equal(countBefore, 11);
  const fallback = await engine.recommend({ provider: 'kw', category: '未知分类' });
  assert.equal(fallback.category, 'daily');
  assert.equal(fallback.tracks.length, 20);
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
      const entry = { id: '123', name: '跑步歌单', uname: '用户', total: '61', listencnt: '456' };
      return Response.json({ data: { data: [entry, entry, null] } });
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
  const lists = await call('playlists', { id: '366' });
  assert.deepEqual(lists, [{ id: '123', name: '跑步歌单', creator: '用户', total: 61, plays: 456, cover: '' }]);
  const page = await call('playlistTracks', { id: lists[0].id, page: 2 });
  assert.equal(page.tracks[0].id, 'kw:987');
  assert.equal(page.tracks[0].sourceId, 'lx-test');
  assert.equal(page.tracks[0].duration, 205);
  assert.equal(page.hasMore, true);
  await assert.rejects(engine.playlists({ id: '1&pn=3' }), /编号无效/);
  await assert.rejects(engine.playlistTracks({ id: '123', page: 0 }), /页码无效/);
});
