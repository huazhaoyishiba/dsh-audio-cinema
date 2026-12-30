import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KG_CHARTS, TX_CHARTS, parseKgChart, fetchKgChart, parseTxChart, fetchTxChart,
  parseWyToplist, parseWyChart, fetchProviderCharts,
} from '../src/music/provider-charts.mjs';
import { createCinema } from '../src/engine.mjs';
import { parseRecommendInput } from '../src/protocol.mjs';

function okJson(body) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

function kgSongs(count) {
  return Array.from({ length: count }, (_, i) => ({
    songname: `酷狗歌${i + 1}`,
    filename: `甲、乙 - 酷狗歌${i + 1}`,
    authors: [{ author_name: '甲' }, { author_name: '乙' }],
    duration: 237,
    audio_id: 1000 + i,
    album_audio_id: 2000 + i,
    album_id: 7,
    hash: `HASH${i}`,
    filesize: 5242880,
    '320hash': `H320${i}`,
    '320filesize': 10485760,
    sqhash: `HSQ${i}`,
    sqfilesize: 31457280,
    trans_param: { union_cover: 'http://imge.kugou.com/stdmusic/{size}/cover.jpg' },
  }));
}

function txSongs(count) {
  return Array.from({ length: count }, (_, i) => ({
    data: {
      songmid: `mid${i}`,
      strMediaMid: `media${i}`,
      songid: 9000 + i,
      songname: `QQ歌${i + 1}`,
      albummid: 'albMid',
      albumname: '专辑名',
      interval: 214,
      singer: [{ mid: 's1', name: '周深' }, { mid: 's2', name: '合唱' }],
      size128: 3571200,
      size320: 8934400,
      sizeflac: 0,
    },
  }));
}

function wyTracks(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: 111 + i,
    name: `云歌${i + 1}`,
    ar: [{ name: '甲' }, { name: '乙' }],
    al: { id: 9, name: '云专辑', picUrl: 'http://p1.music.126.net/a.jpg' },
    dt: 245000,
  }));
}

function lxState() {
  return {
    schemaVersion: 1,
    sources: [{
      config: {
        id: 'lx-test', name: '测试 LX', kind: 'lx',
        providers: [{ id: 'kw', name: '酷我音乐' }, { id: 'kg', name: '酷狗音乐' }, { id: 'tx', name: 'QQ音乐' }, { id: 'wy', name: '网易云音乐' }],
        qualitys: ['128k', '320k'],
      },
      origin: { type: 'script' },
    }],
    activeSourceId: 'lx-test',
    settings: { quality: '128k' },
    favorites: [],
    history: [],
  };
}

test('酷狗榜单：解析歌手、封面、时长与各档位 hash，单次最多 20 首', async () => {
  const data = { err_code: 0, data: { total: 500, info: kgSongs(25) } };
  const items = parseKgChart(data);
  assert.equal(items.length, 20);
  const first = items[0];
  assert.equal(first.singer, '甲、乙');
  assert.equal(first.name, '酷狗歌1');
  assert.equal(first.source, 'kg');
  assert.equal(first.songmid, '1000');
  assert.equal(first.albumAudioId, 2000);
  assert.equal(first.hash, 'HASH0');
  assert.equal(first.interval, '03:57');
  assert.equal(first._interval, 237);
  assert.equal(first.img, 'https://imge.kugou.com/stdmusic/400/cover.jpg');
  assert.deepEqual(first.types, [
    { type: '128k', size: '5.00MB' }, { type: '320k', size: '10.00MB' }, { type: 'flac', size: '30.00MB' },
  ]);
  assert.deepEqual(first._types['128k'], { size: '5.00MB', hash: 'HASH0' });
  assert.deepEqual(first._types['320k'], { size: '10.00MB', hash: 'H3200' });
  assert.deepEqual(first._types['flac'], { size: '30.00MB', hash: 'HSQ0' });
  assert.equal(parseKgChart(data, 5).length, 5);
  assert.equal(parseKgChart(data, 500).length, 25, '上限 30 仍受实际条数 25 限制');

  // authors 为空时退回 filename 的歌手前缀；缺 hash 的条目被丢弃。
  const odd = parseKgChart({ data: { info: [
    { songname: '无名歌', filename: '某歌手 - 无名歌', authors: [], duration: 61, audio_id: 9, hash: 'H-ODD' },
    { songname: '无 hash', authors: [{ author_name: '甲' }], duration: 100 },
  ] } });
  assert.equal(odd.length, 1);
  assert.equal(odd[0].singer, '某歌手');
  assert.equal(odd[0].interval, '01:01');

  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), headers: options?.headers ?? {} });
    return okJson(data);
  };
  const viaFetch = await fetchKgChart('8888', { fetchImpl, timeoutMs: 3000 });
  assert.equal(viaFetch.length, 20);
  assert.match(calls[0].url, /^http:\/\/mobilecdn\.kugou\.com\/api\/v3\/rank\/song\?rankid=8888&page=1&pagesize=20&version=9108&plat=0&with_res_tag=0$/);
  assert.ok(calls[0].headers['User-Agent']);
  await assert.rejects(() => fetchKgChart('abc', { fetchImpl }), /酷狗榜单编号无效/);
  await assert.rejects(() => fetchKgChart('8888', { fetchImpl: async () => okJson({ err_code: 30000 }) }), /酷狗榜单返回异常/);
  await assert.rejects(() => fetchProviderCharts('kg', { fetchImpl: async () => okJson({ data: { info: [] } }) }), /榜单暂无曲目/);
});

test('QQ音乐巅峰榜：解析 songlist.data、strMediaMid、歌手数组与封面，分类回落首个', async () => {
  const data = { code: 0, topinfo: { ListName: '巅峰榜·热歌' }, songlist: txSongs(25) };
  const items = parseTxChart(data);
  assert.equal(items.length, 20);
  const first = items[0];
  assert.equal(first.singer, '周深、合唱');
  assert.equal(first.name, 'QQ歌1');
  assert.equal(first.albumName, '专辑名');
  assert.equal(first.albumId, 'albMid');
  assert.equal(first.source, 'tx');
  assert.equal(first.songmid, 'mid0');
  assert.equal(first.strMediaMid, 'media0');
  assert.equal(first.songId, 9000);
  assert.equal(first.interval, '03:34');
  assert.equal(first.img, 'https://y.gtimg.cn/music/photo_new/T002R300x300M000albMid.jpg');
  assert.deepEqual(first.types, [{ type: '128k', size: '3.41MB' }, { type: '320k', size: '8.52MB' }]);
  assert.equal(first._types['320k'].size, '8.52MB');

  // 没有档位大小时兜底 128k；专辑 mid 为“空”时用首位歌手 mid 的封面。
  const fallbackPic = parseTxChart({ songlist: [{ data: {
    songmid: 'm1', songname: '空封面', albummid: '空', interval: 10, singer: [{ mid: 'singMid', name: '歌手' }],
  } }] });
  assert.equal(fallbackPic[0].strMediaMid, 'm1');
  assert.equal(fallbackPic[0].img, 'https://y.gtimg.cn/music/photo_new/T001R300x300M000singMid.jpg');
  assert.deepEqual(fallbackPic[0].types, [{ type: '128k', size: '' }]);

  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), headers: options?.headers ?? {} });
    return okJson(data);
  };
  const result = await fetchTxChart('26', { fetchImpl, timeoutMs: 3000 });
  assert.equal(result.name, '巅峰榜·热歌');
  assert.equal(result.items.length, 20);
  assert.ok(calls[0].url.startsWith('https://c.y.qq.com/v8/fcg-bin/fcg_v8_toplist_cp.fcg?topid=26&'));
  assert.ok(calls[0].url.includes('song_begin=0') && calls[0].url.includes('song_num=20'));
  await assert.rejects(() => fetchTxChart('x'), /QQ音乐榜单编号无效/);
  await assert.rejects(() => fetchTxChart('26', { fetchImpl: async () => okJson({ code: 1 }) }), /QQ音乐榜单返回异常/);

  const picked = await fetchProviderCharts('tx', { category: '62', fetchImpl: async () => okJson(data) });
  assert.equal(picked.provider, 'tx');
  assert.equal(picked.category, '62');
  assert.deepEqual(picked.categories, TX_CHARTS);
  assert.equal(picked.items.length, 20);
  const fell = await fetchProviderCharts('tx', { category: '不存在', fetchImpl: async () => okJson(data) });
  assert.equal(fell.category, '26');
  const kgPicked = await fetchProviderCharts('kg', { category: '6666', fetchImpl: async () => okJson({ data: { info: kgSongs(25) } }) });
  assert.equal(kgPicked.category, '6666');
  assert.deepEqual(kgPicked.categories, KG_CHARTS);
});

test('网易云榜单：解析 toplist 分类与 playlist/detail 曲目，eapi 参数随请求变化', async () => {
  const top = parseWyToplist({ code: 200, list: [
    { id: 19723756, name: '飙升榜' }, { id: 3779629, name: '新歌榜' },
    { id: 'bad', name: '无效' }, { id: 3779629, name: '重复榜单' }, { id: 1, name: '  ' },
  ] });
  assert.deepEqual(top, [{ id: '19723756', name: '飙升榜' }, { id: '3779629', name: '新歌榜' }]);

  const items = parseWyChart({ code: 200, result: { tracks: wyTracks(25) } });
  assert.equal(items.length, 20);
  const first = items[0];
  assert.equal(first.singer, '甲、乙');
  assert.equal(first.name, '云歌1');
  assert.equal(first.albumName, '云专辑');
  assert.equal(first.albumId, 9);
  assert.equal(first.source, 'wy');
  assert.equal(first.songmid, 111);
  assert.equal(first.interval, '04:05');
  assert.equal(first.img, 'https://p1.music.126.net/a.jpg');
  assert.deepEqual(first.types, [{ type: '128k', size: '' }, { type: '320k', size: '' }]);
  assert.deepEqual(items[0]._types, { '128k': { size: '' }, '320k': { size: '' } });

  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), method: options?.method, body: String(options?.body ?? ''), headers: options?.headers ?? {} });
    if (calls.length % 2 === 1) return okJson({ code: 200, list: [{ id: 19723756, name: '飙升榜' }, { id: 3779629, name: '新歌榜' }] });
    return okJson({ code: 200, result: { tracks: wyTracks(25) } });
  };
  const result = await fetchProviderCharts('wy', { fetchImpl, timeoutMs: 3000 });
  assert.equal(result.provider, 'wy');
  assert.equal(result.category, '19723756');
  assert.deepEqual(result.categories, [{ id: '19723756', name: '飙升榜' }, { id: '3779629', name: '新歌榜' }]);
  assert.equal(result.items.length, 20);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.url, 'https://interface.music.163.com/eapi/batch');
    assert.equal(call.method, 'POST');
    assert.match(call.body, /^params=[0-9A-F]+$/);
    assert.equal(call.headers['Content-Type'], 'application/x-www-form-urlencoded');
  }
  assert.notEqual(calls[0].body, calls[1].body);

  const second = await fetchProviderCharts('wy', { category: '3779629', fetchImpl, timeoutMs: 3000 });
  assert.equal(second.category, '3779629');
  assert.equal(calls.length, 4);

  // 请求失败（无网络）与空结果都抛出明确原因。
  await assert.rejects(() => fetchProviderCharts('wy', { fetchImpl: async () => { throw new Error('网络连接被重置'); }, timeoutMs: 1000 }), /网络连接被重置/);
  await assert.rejects(() => fetchProviderCharts('wy', { fetchImpl: async () => okJson({ code: 200, list: [] }) }), /榜单暂无数据/);
  await assert.rejects(() => fetchProviderCharts('mg', {}), /暂不支持该平台的推荐：mg/);
});

test('引擎：recommend 按 provider 路由到各平台榜单，缺 provider 或不支持时返回空，失败抛中文原因', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href.startsWith('http://mobilecdn.kugou.com/api/v3/rank/song?')) return okJson({ err_code: 0, data: { info: kgSongs(25) } });
    if (href.startsWith('https://c.y.qq.com/v8/fcg-bin/fcg_v8_toplist_cp.fcg?')) return okJson({ code: 0, topinfo: { ListName: '巅峰榜·飙升榜' }, songlist: txSongs(25) });
    throw new Error('unexpected fetch: ' + href);
  };
  const engine = createCinema({ load: () => lxState(), save: async () => {}, fetchImpl, timeoutMs: 3000, now: () => 1000 });

  const kg = await engine.recommend({ provider: 'kg' });
  assert.equal(kg.provider, 'kg');
  assert.equal(kg.category, '8888');
  assert.deepEqual(kg.categories, KG_CHARTS);
  assert.equal(kg.tracks.length, 20);
  assert.equal(kg.tracks[0].provider, 'kg');
  assert.equal(kg.tracks[0].id, 'kg:HASH0');
  assert.equal(kg.tracks[0].title, '酷狗歌1');
  assert.equal(kg.tracks[0].artist, '甲、乙');
  assert.equal(kg.tracks[0].duration, 237);
  assert.equal(kg.tracks[0].cover, 'https://imge.kugou.com/stdmusic/400/cover.jpg');
  assert.equal(kg.tracks[0].sourceId, 'lx-test');
  assert.equal(kg.tracks[0].raw.hash, 'HASH0');

  const kgRising = await engine.recommend({ provider: 'kg', category: '6666' });
  assert.equal(kgRising.category, '6666');
  assert.ok(calls.some((href) => href.includes('rankid=6666&page=1&pagesize=20')));

  const tx = await engine.recommend({ provider: 'tx', category: '62' });
  assert.equal(tx.provider, 'tx');
  assert.equal(tx.category, '62');
  assert.deepEqual(tx.categories, TX_CHARTS);
  assert.equal(tx.tracks.length, 20);
  assert.equal(tx.tracks[0].provider, 'tx');
  assert.equal(tx.tracks[0].id, 'tx:mid0');
  assert.equal(tx.tracks[0].title, 'QQ歌1');
  assert.equal(tx.tracks[0].artist, '周深、合唱');
  assert.equal(tx.tracks[0].duration, 214);
  assert.equal(tx.tracks[0].raw.strMediaMid, 'media0');
  assert.ok(calls.some((href) => href.includes('topid=62&') && href.includes('song_num=20')));

  // 没带 provider、或该平台不在当前音源 providers 里：返回空结构，不请求上游。
  const before = calls.length;
  for (const input of [{}, { category: '8888' }, { provider: 'mg' }]) {
    const empty = await engine.recommend(input);
    assert.deepEqual(empty.tracks, []);
    assert.equal(empty.provider, '');
    assert.deepEqual(empty.categories, []);
  }
  assert.equal(calls.length, before);

  // 上游失败：抛出带平台原因的"热门推荐加载失败"。
  const broken = createCinema({
    load: () => lxState(), save: async () => {}, timeoutMs: 1000, now: () => 1000,
    fetchImpl: async () => { throw new Error('连接被拒绝'); },
  });
  await assert.rejects(() => broken.recommend({ provider: 'kg' }), /热门推荐加载失败：/);
  await assert.rejects(() => broken.recommend({ provider: 'wy' }), /热门推荐加载失败：/);

  // 协议层：provider 为可选短字符串，非字符串拒绝。
  assert.deepEqual(parseRecommendInput({ provider: 'kg', category: '8888' }), { provider: 'kg', category: '8888' });
  assert.deepEqual(parseRecommendInput({}), {});
  assert.deepEqual(parseRecommendInput(null), {});
  assert.throws(() => parseRecommendInput({ provider: 123 }), TypeError);
  assert.throws(() => parseRecommendInput({ provider: 'k'.repeat(65) }), TypeError);
});
