import test from 'node:test';
import assert from 'node:assert/strict';
import { rewritePlaylist, isPlaylist } from '../src/film/m3u8.mjs';
import * as t1 from '../src/film/adapters/t1-json.mjs';
import * as t0 from '../src/film/adapters/t0-xml.mjs';
import { createFilmEngine } from '../src/film/engine.mjs';
import {
  parseFilmAction, parseFilmImportInput, parseFilmSearchInput, parseFilmPlayInput,
  parseFilmHistoryItem, parseFilmFavoriteItem, parseFilmActionResult, parseFilmPlayResult,
  FILM_PLAY_PREFIX,
} from '../src/protocol.mjs';

// ── 协议校验 ────────────────────────────────────────────────

test('影视协议：导入参数、搜索参数与播放序号校验', () => {
  assert.deepEqual(parseFilmImportInput({ text: 'https://a.test/api' }), { text: 'https://a.test/api' });
  assert.throws(() => parseFilmImportInput({}), /请提供配置地址或配置内容/);
  assert.throws(() => parseFilmImportInput({ url: 'ftp://a.test/x.json' }), /http/);
  assert.throws(() => parseFilmImportInput({ text: 123 }), /配置内容无效/);
  assert.throws(() => parseFilmAction({ type: 'source.import', input: { text: 'x' } }) && parseFilmAction({ type: 'source.toggle', id: 'a', enabled: 'yes' }), /启用状态无效/);
  assert.throws(() => parseFilmAction({ type: 'favorite.toggle', item: { siteId: '', videoId: 'v', title: 't' } }), /站点 ID无效/);
  const fav = parseFilmAction({ type: 'favorite.toggle', item: { siteId: 's', videoId: 'v', title: 't', poster: 'javascript:alert(1)' } });
  assert.equal(fav.item.poster, '', '非 http(s) 海报被清空');
  assert.throws(() => parseFilmSearchInput({ keyword: 'x', scope: 'everything' }), /搜索范围无效/);
  assert.deepEqual(parseFilmSearchInput({ keyword: ' 流浪地球 ' }), { keyword: '流浪地球', scope: 'site', page: 1 });
  assert.throws(() => parseFilmSearchInput({ keyword: '' }), /搜索关键词无效/);
  assert.throws(() => parseFilmPlayInput({ siteId: 's', videoId: 'v' }), /线路或集数序号无效/);
  assert.deepEqual(parseFilmPlayInput({ siteId: 's', videoId: 'v', lineIndex: 0, episodeIndex: 3 }), { siteId: 's', videoId: 'v', lineIndex: 0, episodeIndex: 3 });
  assert.throws(() => parseFilmPlayInput({ siteId: 's', videoId: 'v', lineIndex: -1, episodeIndex: 0 }), /线路序号无效/);
  const history = parseFilmHistoryItem({ siteId: 's', videoId: 'v', title: '片', lineIndex: 1, episodeIndex: 2, progress: 12.5, duration: 100 });
  assert.equal(history.progress, 12.5);
  assert.equal(parseFilmHistoryItem({ siteId: 's', videoId: 'v', title: '片', progress: -3 }).progress, 0, '负进度归零');
  assert.equal(parseFilmFavoriteItem({ siteId: 's', videoId: 'v', title: '片' }).poster, '');
  assert.throws(() => parseFilmPlayResult({ url: 'http://evil/x', kind: 'hls' }), /影视播放地址无效/);
  assert.throws(() => parseFilmPlayResult({ url: FILM_PLAY_PREFIX, kind: 'other' }), /影视播放类型无效/);
  assert.throws(() => parseFilmActionResult({ state: { schemaVersion: 2 }, info: '' }), /影视数据版本无效/);
});

// ── HLS 重写 ────────────────────────────────────────────────

test('m3u8 重写：主列表、子列表、密钥、初始化段与分片', () => {
  const master = [
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="中文",URI="audio/zh.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1280000,AUDIO="aud"',
    '720p/index.m3u8?t=1',
    '#EXT-X-STREAM-INF:BANDWIDTH=2560000',
    'https://cdn2.test/1080p/index.m3u8',
    '',
  ].join('\n');
  const calls = [];
  const build = (url, meta) => { calls.push([url, meta.playlist]); return `/proxy/${calls.length}`; };
  const out = rewritePlaylist(master, 'https://cdn.test/hls/master.m3u8', build);
  assert.deepEqual(calls, [
    ['https://cdn.test/hls/audio/zh.m3u8', true],
    ['https://cdn.test/hls/720p/index.m3u8?t=1', true],
    ['https://cdn2.test/1080p/index.m3u8', true],
  ]);
  assert.match(out, /#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="中文",URI="\/proxy\/1"/);
  assert.match(out, /#EXT-X-STREAM-INF:BANDWIDTH=1280000,AUDIO="aud"\n\/proxy\/2/);
  assert.match(out, /#EXT-X-STREAM-INF:BANDWIDTH=2560000\n\/proxy\/3/);

  const media = [
    '\uFEFF#EXTM3U',
    '#EXT-X-TARGETDURATION:6',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://key.test/k.bin",IV=0x1234',
    '#EXT-X-MAP:URI="../init.mp4"',
    '#EXTINF:6.0,',
    'seg-1.ts',
    '#EXTINF:6.0,',
    '/abs/seg-2.ts?token=a&b=c',
    '#EXTINF:6.0,',
    'data:text/plain;base64,AAAA',
    '#EXT-X-ENDLIST',
    '',
  ].join('\n');
  const calls2 = [];
  const out2 = rewritePlaylist(media, 'https://cdn.test/hls/101/720p/index.m3u8?redirect=0', (url, meta) => { calls2.push([url, meta.playlist]); return `/p/${calls2.length}`; });
  assert.deepEqual(calls2, [
    ['https://key.test/k.bin', false],
    ['https://cdn.test/hls/101/init.mp4', false],
    ['https://cdn.test/hls/101/720p/seg-1.ts', false],
    ['https://cdn.test/abs/seg-2.ts?token=a&b=c', false],
  ]);
  assert.match(out2, /#EXT-X-KEY:METHOD=AES-128,URI="\/p\/1",IV=0x1234/);
  assert.match(out2, /#EXT-X-MAP:URI="\/p\/2"/);
  assert.match(out2, /\n\/p\/3\n/);
  assert.match(out2, /\n\/p\/4\n/);
  assert.match(out2, /data:text\/plain;base64,AAAA/, 'data: URI 原样保留');
  assert.equal(isPlaylist('#EXTINF:6.0,\nseg.ts'), false);
  assert.equal(isPlaylist('\uFEFF#EXTM3U\n'), true);
});

// ── 适配器（直接测试，不走引擎） ─────────────────────────────

const T1_BASE = 'https://t1.test/api.php/provide/vod/';
const T0_BASE = 'https://t0.test/api.php/provide/vod/';

const T1_VIDEO = {
  vod_id: 101, vod_name: '测试影片', vod_pic: 'https://img.test/a.jpg', vod_year: '2024', type_name: '剧情',
  vod_remarks: 'HD', vod_content: '<p>简介&amp;内容</p><script>bad()</script>',
  vod_play_from: 'm3u8线路$$$备用',
  vod_play_url: '第1集$https://cdn.test/hls/101/index.m3u8#第2集$https://cdn.test/hls/101/2.m3u8$$$正片$https://cdn.test/direct/101.mp4',
};

const T0_LIST = `<?xml version="1.0" encoding="utf-8"?>
<rss version="5.1"><list page="1" pagecount="3" pagesize="20" recordcount="45">
<video><last>2024-01-01</last><id>77</id><name><![CDATA[XML 影片]]></name><type>动作</type><pic>https://img.test/x.jpg</pic><year>2023</year><note>HD</note></video>
</list><class><ty id="1">电影</ty><ty id="2">连续剧</ty></class></rss>`;

const T0_DETAIL = `<?xml version="1.0" encoding="utf-8"?>
<rss version="5.1"><list page="1" pagecount="1" pagesize="20" recordcount="1">
<video><id>77</id><name><![CDATA[XML 影片]]></name><type>动作</type><pic>https://img.test/x.jpg</pic><year>2023</year><note>HD</note><des><![CDATA[<p>一段 & 简介</p>]]></des>
<dl><dd flag="m3u8">第1集$https://cdn.test/hls/77/index.m3u8#第2集$https://cdn.test/hls/77/2.m3u8</dd><dd flag="mp4">HD$https://cdn.test/direct/77.mp4</dd></dl></video>
</list></rss>`;

function xmlResponse(text) {
  return new Response(text, { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}

function makeCmsFetch(calls = []) {
  return async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    calls.push({ url: url.toString(), headers: init.headers ?? {} });
    if (url.hostname === 'img.test') return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
    if (url.hostname === 't1.test') {
      const ac = url.searchParams.get('ac');
      if (ac === 'class' || ac === 'list') return Response.json({ code: 1, class: [{ type_id: 1, type_name: '电影', type_pid: 0 }, { type_id: 2, type_name: '连续剧', type_pid: 0 }], list: [T1_VIDEO] });
      if (ac === 'detail') return Response.json({ code: 1, list: [] });
      if (ac === 'videolist' && url.searchParams.get('t')) return Response.json({ code: 1, page: Number(url.searchParams.get('pg')) || 1, pagecount: 9, total: 45, list: [T1_VIDEO] });
      if (url.searchParams.get('ids')) return Response.json({ code: 1, list: [T1_VIDEO], page: 1, pagecount: 1, total: 1 });
      assert.equal(url.searchParams.get('wd'), '测试');
      return Response.json({ code: 1, page: Number(url.searchParams.get('pg')), pagecount: 3, total: 45, list: [T1_VIDEO] });
    }
    if (url.hostname === 't0.test') {
      if (url.searchParams.get('ac') === 'list' || url.searchParams.get('ac') === 'class') return xmlResponse(T0_LIST);
      if (url.searchParams.get('ids')) return xmlResponse(T0_DETAIL);
      assert.equal(url.searchParams.get('wd'), '测试');
      return xmlResponse(T0_LIST);
    }
    throw new Error(`unexpected fetch ${url}`);
  };
}

test('T1 JSON 适配器：搜索、详情与字段清洗', async () => {
  const calls = [];
  const fetchImpl = makeCmsFetch(calls);
  const site = { api: T1_BASE };
  const categories = await t1.listCategories(site, { fetchImpl, timeoutMs: 3000 });
  assert.deepEqual(categories.map((c) => c.name), ['电影', '连续剧']);
  const recommend = await t1.browseSite(site, { page: 1 }, { fetchImpl, timeoutMs: 3000 });
  assert.deepEqual(recommend.items.map((item) => item.name), ['测试影片']);
  assert.ok(calls.some((call) => /[?&]ac=class(&|$)/.test(call.url)), '推荐列表使用 ac=class（zyfun homeVod）');
  const byCategory = await t1.browseSite(site, { categoryId: '2', page: 2 }, { fetchImpl, timeoutMs: 3000 });
  assert.deepEqual(byCategory.items.map((item) => item.name), ['测试影片']);
  assert.match(calls.at(-1).url, /ac=videolist/);
  assert.match(calls.at(-1).url, /t=2/);
  assert.match(calls.at(-1).url, /pg=2/);
  const page = await t1.searchSite(site, '测试', 2, { fetchImpl, timeoutMs: 3000 });
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].poster, 'https://img.test/a.jpg');
  assert.equal(page.hasMore, true);
  assert.equal(page.total, 45);
  assert.match(calls.at(-1).url, /pg=2/);

  const detail = await t1.detailSite(site, '101', { fetchImpl, timeoutMs: 3000 });
  assert.equal(detail.name, '测试影片');
  assert.equal(detail.summary, '简介&内容');
  assert.deepEqual(detail.lines.map((l) => l.name), ['m3u8线路', '备用']);
  assert.equal(detail.lines[0].episodes.length, 2);
  assert.equal(detail.lines[0].episodes[1].url, 'https://cdn.test/hls/101/2.m3u8');
  assert.equal(detail.lines[1].episodes[0].url, 'https://cdn.test/direct/101.mp4');

  await assert.rejects(t1.detailSite({ api: 'https://img.test/not-json' }, '1', { fetchImpl, timeoutMs: 3000 }), /不是合法 JSON/);
});

test('T0 XML 适配器：列表、分类与详情线路', async () => {
  const fetchImpl = makeCmsFetch();
  const site = { api: T0_BASE };
  const categories = await t0.listCategories(site, { fetchImpl, timeoutMs: 3000 });
  assert.deepEqual(categories.map((c) => c.name), ['电影', '连续剧']);
  const page = await t0.searchSite(site, '测试', 1, { fetchImpl, timeoutMs: 3000 });
  assert.equal(page.items[0].name, 'XML 影片');
  assert.equal(page.items[0].category, '动作');
  assert.equal(page.hasMore, true);
  assert.equal(page.total, 45);
  const detail = await t0.detailSite(site, '77', { fetchImpl, timeoutMs: 3000 });
  assert.equal(detail.summary, '一段 & 简介');
  assert.deepEqual(detail.lines.map((l) => l.name), ['m3u8', 'mp4']);
  assert.equal(detail.lines[0].episodes[0].url, 'https://cdn.test/hls/77/index.m3u8');
  assert.equal(detail.lines[1].episodes[0].name, 'HD');
});

// ── 引擎：站点源 + 搜索聚合 + 持久化 ─────────────────────────

function createStore(initial) {
  const store = { value: initial ?? {}, saves: 0 };
  return store;
}

const SITE_CONFIG = {
  site: [
    { name: 'T1源', api: T1_BASE, group: '默认', search: true },
    { name: 'T0源', api: T0_BASE, type: 0 },
    { name: '脚本源', api: 'https://drpy.test/api', type: 7 },
    { name: '故障源', api: 'https://broken.test/api.php/provide/vod/' },
    { name: '坏配置' },
  ],
};

async function cdnFetch(url, init = {}) {
  const path = url.pathname;
  const range = init.headers?.Range;
  const method = init.method ?? 'GET';
  assert.equal(method, 'GET');
  const text = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } });
  const bytes = (length, contentType, total = length * 2) => {
    let start = 0;
    let end = length - 1;
    let status = 200;
    const headers = { 'Content-Type': contentType, 'Accept-Ranges': 'bytes' };
    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      assert.ok(m, `bad range ${range}`);
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
      headers['Content-Length'] = String(end - start + 1);
    } else {
      end = total - 1;
      headers['Content-Length'] = String(total);
    }
    const data = new Uint8Array(end - start + 1).fill(length % 251);
    return new Response(data, { status, headers });
  };
  if (path === '/hls/101/index.m3u8') return text([
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="中文",URI="audio/zh.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1280000,AUDIO="aud"',
    '720p/index.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=2560000',
    '1080p/index.m3u8',
    '',
  ].join('\n'));
  if (path === '/hls/101/720p/index.m3u8') return text([
    '#EXTM3U', '#EXT-X-TARGETDURATION:6',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://key.test/k.bin",IV=0x1234',
    '#EXT-X-MAP:URI="../init.mp4"',
    '#EXTINF:6.0,', 'seg-1.ts',
    '#EXTINF:6.0,', '/abs/seg-2.ts?token=abc',
    '#EXT-X-ENDLIST', '',
  ].join('\n'));
  if (path === '/hls/101/1080p/index.m3u8') return text('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nhd-1.ts\n#EXT-X-ENDLIST\n');
  if (path === '/hls/101/audio/zh.m3u8') return text('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\naudio-1.aac\n#EXT-X-ENDLIST\n');
  if (path.endsWith('.ts') || path.endsWith('.aac')) return bytes(8, 'video/mp2t', 100);
  if (path === '/hls/101/init.mp4' || path === '/direct/101.mp4') return bytes(16, 'video/mp4', 1000);
  return new Response('not found', { status: 404 });
}

function cdnFetchAware(calls) {
  const base = makeCmsFetch(calls);
  return async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname === 'broken.test') throw new Error('connect ECONNREFUSED');
    if (url.hostname === 'cdn.test') {
      calls.push({ url: url.toString(), headers: init?.headers ?? {}, cdn: true });
      return cdnFetch(url, init);
    }
    if (url.hostname === 'key.test') {
      calls.push({ url: url.toString(), headers: init?.headers ?? {}, cdn: true });
      assert.equal(url.pathname, '/k.bin');
      return new Response(new Uint8Array(16).fill(7), { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
    }
    return base(input, init);
  };
}

test('影视引擎：导入、搜索聚合、详情、播放代理与持久化', async () => {
  const calls = [];
  const store = createStore();
  const film = createFilmEngine({
    load: async () => store.value,
    save: async (value) => { store.value = value; store.saves += 1; },
    fetchImpl: cdnFetchAware(calls),
    timeoutMs: 3000,
    streamTtlMs: 60000,
  });

  const initial = await film.state();
  assert.equal(initial.sources.length, 0);
  assert.equal(initial.settings.scope, 'site');

  const imported = await film.dispatch({ type: 'source.import', input: { text: JSON.stringify(SITE_CONFIG) } });
  assert.equal(imported.state.sources.length, 4);
  assert.match(imported.info, /已导入 4 个新站点/);
  assert.match(imported.info, /跳过 1 个无效项/);
  const byName = Object.fromEntries(imported.state.sources.map((s) => [s.name, s]));
  assert.equal(byName['T1源'].supported, true);
  assert.equal(byName['T1源'].isActive, true);
  assert.equal(byName['T1源'].adapter, 'T1 JSON');
  assert.equal(byName['T1源'].group, '默认');
  assert.equal(byName['T0源'].supported, true);
  assert.equal(byName['T0源'].isActive, true);
  assert.equal(byName['脚本源'].supported, false);
  assert.equal(byName['脚本源'].isActive, false);
  assert.match(byName['脚本源'].unsupportedReason, /T3 DRPY/);
  assert.equal(imported.state.settings.currentSiteId, byName['T1源'].id, '默认选中第一个可用站点');

  // 切换当前站点后，首页推荐跟随新站点
  const homeT1 = await film.home();
  assert.equal(homeT1.siteName, 'T1源');
  assert.deepEqual(homeT1.items.map((item) => item.name), ['测试影片']);
  await film.dispatch({ type: 'settings.update', settings: { currentSiteId: byName['T0源'].id } });
  const homeT0 = await film.home();
  assert.equal(homeT0.siteName, 'T0源');
  assert.deepEqual(homeT0.items.map((item) => item.name), ['XML 影片']);
  await film.dispatch({ type: 'settings.update', settings: { currentSiteId: byName['T1源'].id } });

  await assert.rejects(film.dispatch({ type: 'source.toggle', id: byName['脚本源'].id, enabled: true }), /暂不支持/);

  // 单站搜索
  const single = await film.search({ keyword: '测试', scope: 'site', page: 1 });
  assert.equal(single.groups.length, 1);
  assert.equal(single.groups[0].ok, true);
  assert.equal(single.groups[0].items[0].name, '测试影片');
  assert.equal(single.groups[0].items[0].siteName, 'T1源');
  assert.equal(single.total, 1);

  // 聚合搜索：一个站点失败不影响其他组
  const all = await film.search({ keyword: '测试', scope: 'all', page: 1 });
  assert.deepEqual(all.groups.map((g) => [g.siteName, g.ok]), [['T1源', true], ['T0源', true], ['故障源', false]]);
  assert.equal(all.groups[1].items[0].name, 'XML 影片');
  assert.match(all.groups[2].error, /ECONNREFUSED/);
  assert.equal(all.total, 2);

  // 停用故障源后不再参与聚合
  await film.dispatch({ type: 'source.toggle', id: byName['故障源'].id, enabled: false });
  const afterToggle = await film.search({ keyword: '测试', scope: 'all', page: 1 });
  assert.equal(afterToggle.groups.length, 2);
  const disabledSingle = film.search({ keyword: '测试', scope: 'site', siteId: byName['故障源'].id });
  await assert.rejects(disabledSingle, /已停用/);

  // 详情
  const detail = await film.detail({ siteId: byName['T1源'].id, videoId: '101' });
  assert.equal(detail.name, '测试影片');
  assert.equal(detail.lines.length, 2);

  // 无效的线路/集数
  await assert.rejects(film.play({ siteId: byName['T1源'].id, videoId: '101', lineIndex: 5, episodeIndex: 0 }), /线路不存在/);
  await assert.rejects(film.play({ siteId: byName['T1源'].id, videoId: '101', lineIndex: 0, episodeIndex: 9 }), /该集不存在/);

  // 播放 HLS：创建会话 → 重写主列表 → 子列表 → 密钥/初始化段/分片
  const play = await film.play({ siteId: byName['T1源'].id, videoId: '101', lineIndex: 0, episodeIndex: 0 });
  assert.equal(play.kind, 'hls');
  assert.ok(play.url.startsWith(FILM_PLAY_PREFIX));
  const masterPath = new URL(play.url, 'http://localhost').pathname;
  const master = await film.serve(masterPath);
  assert.equal(master.status, 200);
  assert.match(master.headers['Content-Type'], /mpegurl/);
  assert.match(master.body, /#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="中文",URI="\/audio-cinema\/film\/part\//);
  const partUrls = [...master.body.matchAll(/\/audio-cinema\/film\/part\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+/g)].map((m) => m[0]);
  assert.equal(partUrls.length, 3, '主列表引用 3 个资源：音频列表、720p、1080p');
  assert.ok(!master.body.includes('720p/index.m3u8'), '原始子列表地址已被替换');

  const parts = [];
  for (const path of new Set(partUrls)) {
    const served = await film.serve(path);
    assert.equal(served.status, 200, `serve ${path}`);
    parts.push(served);
  }
  const mediaPlaylist = parts.find((p) => typeof p.body === 'string' && p.body.includes('#EXT-X-KEY'));
  assert.ok(mediaPlaylist, '找到 720p 子播放列表');
  // 同一 URL 重复登记应复用同一 token
  const again = await film.serve(masterPath);
  assert.equal(again.body, master.body, '相同的上游播放列表得到稳定的代理地址');

  // 从 720p 媒体列表中按出现顺序取出：密钥、初始化段、两个分片
  const mediaPaths = [...mediaPlaylist.body.matchAll(/\/audio-cinema\/film\/part\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+/g)].map((m) => m[0]);
  assert.equal(mediaPaths.length, 4, '媒体列表引用密钥、初始化段和 2 个分片');
  assert.equal(new Set(mediaPaths).size, 4);
  assert.match(mediaPlaylist.body, /IV=0x1234/);
  const servedParts = [];
  for (const [index, path] of mediaPaths.entries()) {
    const wantRange = index >= 2;
    const served = await film.serve(path, wantRange ? { range: 'bytes=0-3' } : {});
    assert.equal(served.status, wantRange ? 206 : 200, `part #${index} status ${served.status}`);
    servedParts.push({ path, served });
  }
  const bodyBytes = async (served) => new Uint8Array(await new Response(served.body).arrayBuffer());
  const keyPart = servedParts.find((p) => p.served.headers['content-type'] === 'application/octet-stream');
  assert.ok(keyPart, '密钥被单独代理');
  assert.equal((await bodyBytes(keyPart.served)).byteLength, 16);
  const initPart = servedParts.find((p) => p.served.headers['content-type'] === 'video/mp4');
  assert.ok(initPart, '初始化段被代理');
  assert.equal(initPart.served.headers['content-range'], undefined, '初始化段不带 Range 时返回 200 全量');
  assert.equal((await bodyBytes(initPart.served)).byteLength, 1000);
  const segPart = servedParts.find((p) => p.served.status === 206);
  assert.ok(segPart, '分片透传 Range');
  assert.equal(segPart.served.headers['content-range'], 'bytes 0-3/100');
  assert.equal((await bodyBytes(segPart.served)).byteLength, 4);
  const ranged = calls.filter((c) => c.cdn && c.headers?.Range === 'bytes=0-3');
  assert.ok(ranged.length >= 1, '上游确实收到 Range 头');

  // 直链 mp4：创建直链会话并透传 206
  const direct = await film.play({ siteId: byName['T1源'].id, videoId: '101', lineIndex: 1, episodeIndex: 0 });
  assert.equal(direct.kind, 'direct');
  const directPath = new URL(direct.url, 'http://localhost').pathname;
  const directRes = await film.serve(directPath, { range: 'bytes=0-15' });
  assert.equal(directRes.status, 206);
  assert.equal(directRes.headers['content-type'], 'video/mp4');
  assert.equal(directRes.headers['content-range'], 'bytes 0-15/1000');
  assert.equal((await bodyBytes(directRes)).byteLength, 16);

  // 无效/过期会话
  const missing = await film.serve(`/audio-cinema/film/play/${'a'.repeat(40)}/master.m3u8`);
  assert.equal(missing.status, 404);

  // 历史、收藏、设置
  let result = await film.dispatch({ type: 'history.add', item: { siteId: byName['T1源'].id, siteName: 'T1源', videoId: '101', title: '测试影片', poster: 'https://img.test/a.jpg', lineIndex: 0, lineName: 'm3u8线路', episodeIndex: 1, episodeName: '第2集', progress: 30, duration: 120 } });
  assert.equal(result.state.history.length, 1);
  assert.equal(result.state.history[0].id, `${byName['T1源'].id}|101`);
  result = await film.dispatch({ type: 'history.add', item: { siteId: byName['T1源'].id, videoId: '101', title: '测试影片', episodeIndex: 1, progress: 90, duration: 120 } });
  assert.equal(result.state.history.length, 1, '同一影片更新而不是重复记录');
  assert.equal(result.state.history[0].progress, 90);

  const fav1 = await film.dispatch({ type: 'favorite.toggle', item: { siteId: byName['T0源'].id, siteName: 'T0源', videoId: '77', title: 'XML 影片', poster: 'https://img.test/x.jpg', year: '2023', category: '动作' } });
  assert.equal(fav1.state.favorites.length, 1);
  assert.match(fav1.info, /已收藏/);
  const favAgain = await film.dispatch({ type: 'favorite.toggle', item: { siteId: byName['T0源'].id, videoId: '77', title: 'XML 影片' } });
  assert.equal(favAgain.state.favorites.length, 0);
  assert.match(favAgain.info, /已取消收藏/);

  const scoped = await film.dispatch({ type: 'settings.update', settings: { scope: 'all', currentSiteId: byName['T0源'].id } });
  assert.equal(scoped.state.settings.scope, 'all');
  assert.equal(scoped.state.settings.currentSiteId, byName['T0源'].id);

  // 新引擎实例从同一存储恢复：源、历史、设置都在，且独立于音乐域
  const restored = createFilmEngine({ load: async () => store.value, save: async (value) => { store.value = value; }, fetchImpl: cdnFetchAware(calls), timeoutMs: 3000, streamTtlMs: 60000 });
  const restoredState = await restored.state();
  assert.equal(restoredState.sources.length, 4);
  assert.equal(restoredState.history.length, 1);
  assert.equal(restoredState.settings.currentSiteId, byName['T0源'].id);
  assert.equal(restoredState.favorites.length, 0);

  const singleFromSettings = await restored.search({ keyword: '测试', scope: 'site', page: 1 });
  assert.equal(singleFromSettings.groups[0].siteName, 'T0源', '未指定站点时使用上次选中的站点');

  // URL 导入配置（补齐：mock 处理 cfg.test）
  const urlStore = createStore();
  const urlFetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname === 'cfg.test') {
      assert.equal(url.pathname, '/sites.json');
      return Response.json({ site: [{ name: 'URL导入源', api: 'https://t1b.test/api.php/provide/vod/' }] });
    }
    return cdnFetchAware(calls)(input, init);
  };
  const urlEngine = createFilmEngine({ load: async () => urlStore.value, save: async (value) => { urlStore.value = value; }, fetchImpl: urlFetch, timeoutMs: 3000, streamTtlMs: 60000 });
  const urlImported = await urlEngine.dispatch({ type: 'source.import', input: { url: 'https://cfg.test/sites.json' } });
  assert.equal(urlImported.state.sources[0].name, 'URL导入源');
  assert.equal(urlImported.state.sources[0].supported, true);
  const plainApi = await urlEngine.dispatch({ type: 'source.import', input: { text: 'https://t1c.test/api.php/provide/vod/' } });
  assert.equal(plainApi.state.sources[1].name, 't1c.test');
  assert.equal(plainApi.state.sources[1].type, 1);

  // 移除当前站点后自动切换到其他可用站点
  const removed = await restored.dispatch({ type: 'source.remove', id: byName['T0源'].id });
  assert.equal(removed.state.sources.length, 3);
  assert.notEqual(removed.state.settings.currentSiteId, byName['T0源'].id);
  await assert.rejects(restored.detail({ siteId: byName['T0源'].id, videoId: '77' }), /不存在或已移除/);
});

test('zyfun 备份兼容：tbl_site 导入、type 字符串、searchable/isActive 标记、playUrl 直链与 json: 解析', async () => {
  const store = { value: null };
  const calls = [];
  const json = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), ac: url.searchParams.get('ac'), wd: url.searchParams.get('wd'), ids: url.searchParams.get('ids') });
    if (url.hostname === 'cbms.test') {
      if (url.searchParams.get('ac') === 'detail') {
        return json({ list: [{
          vod_id: '101', vod_name: '备份里的片子', vod_pic: '/img/p.jpg', vod_year: '2024', type_name: '剧情', vod_remarks: 'HD',
          vod_play_from: '主线路', vod_play_url: '第1集$https://cdn.test/a.mp4#第2集$token=abc#第3集$watch/1',
        }] });
      }
      // ac=videolist 搜索：故意不给 vod_pic，验证详情批量补图
      return json({ list: [{ vod_id: '101', vod_name: '备份里的片子' }], pagecount: 1, total: 1 });
    }
    if (url.hostname === 'xcam.test') {
      const xml = '<?xml version="1.0"?><rss version="5.1"><list pagecount="1" recordcount="1"><video><id>77</id><name>XML片子</name><pic>https://img.test/77.jpg</pic><type>动作</type><dl><dd flag="线路A"><![CDATA[第1集$https://cdn.test/b.m3u8]]></dd></dl></video></list></rss>';
      return new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } });
    }
    if (url.hostname === 'parse.test' && url.pathname === '/j') {
      const token = url.search.slice(1);
      if (token === 'token=abc') return json({ url: 'https://cdn.test/parsed/real.m3u8' });
      return json({ url: 'https://cdn.test/watch/page' });
    }
    if (url.hostname === 'page.test') {
      // 非 json: 的 playUrl：拼接后得到的是网页，应报「需要播放解析器嗅探」
      return new Response('<html><body>播放页</body></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (url.hostname === 'cdn.test') {
      if (url.pathname === '/watch/page') return new Response('<html>watch page</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
      return new Response('DATA', { status: 200, headers: { 'content-type': 'video/mp4' }, });
    }
    throw new Error(`unexpected ${url}`);
  };
  const film = createFilmEngine({ load: async () => store.value, save: async (value) => { store.value = value; }, fetchImpl, timeoutMs: 3000, streamTtlMs: 60000 });

  const backup = {
    tbl_analyze: [],
    tbl_site: [
      { id: 'uuid-1', key: 'dr_demo', name: '备份T1', api: 'https://cbms.test/api.php/provide/vod/', type: '1', isActive: 1, search: 1, playUrl: 'json:https://parse.test/j?', createdAt: 1700000000000 },
      { id: 'uuid-2', key: 'dr_xml', name: '备份T0', api: 'https://xcam.test/api.php/provide/vod/', type: 0, isActive: 1, searchable: true, playUrl: 'https://page.test/play?u=', createdAt: 1700000000001 },
      { id: 'uuid-3', key: 'dr_drpy', name: '需要解析器的源', api: 'https://drpy.test/api', type: 9, isActive: true, search: 1 },
      { id: 'uuid-4', key: 'dr_off', name: '已停用的源', api: 'https://off.test/api.php/provide/vod/', type: 1, isActive: 0, search: 0 },
      { id: 'uuid-5', key: 'dr_bad', name: '坏站点' },
    ],
  };
  const imported = await film.dispatch({ type: 'source.import', input: { text: JSON.stringify(backup) } });
  assert.match(imported.info, /已导入 4 个新站点/);
  assert.match(imported.info, /1 个类型暂不支持，已停用/);
  assert.match(imported.info, /跳过 1 个无效项/);
  const byName = Object.fromEntries(imported.state.sources.map((site) => [site.name, site]));
  assert.equal(byName['备份T1'].type, 1);
  assert.equal(byName['备份T1'].supported, true);
  assert.equal(byName['备份T1'].isActive, true);
  assert.equal(byName['备份T1'].playUrl, 'json:https://parse.test/j?');
  assert.equal(byName['备份T0'].type, 0);
  assert.equal(byName['备份T0'].isActive, true);
  assert.equal(byName['备份T0'].search, true);
  assert.equal(byName['需要解析器的源'].supported, false);
  assert.equal(byName['需要解析器的源'].isActive, false);
  assert.equal(byName['已停用的源'].isActive, false);
  assert.equal(byName['已停用的源'].search, false);
  // 不可启用不支持的 zyfun 类型
  await assert.rejects(film.dispatch({ type: 'source.toggle', id: byName['需要解析器的源'].id, enabled: true }), /暂不支持/);

  // 搜索：T1 走 ac=videolist&wd，缺图用 ac=detail&ids 补全
  const found = await film.search({ keyword: '备份', scope: 'site', page: 1, siteId: byName['备份T1'].id });
  assert.equal(found.groups[0].ok, true);
  assert.equal(found.groups[0].items[0].name, '备份里的片子');
  assert.equal(found.groups[0].items[0].poster, 'https://cbms.test/img/p.jpg');
  const searchCall = calls.find((call) => call.ac === 'videolist' && call.wd === '备份');
  assert.ok(searchCall, 'T1 搜索使用 ac=videolist&wd=');
  const t1DetailCalls = calls.filter((call) => call.ac === 'detail' && call.ids === '101');
  assert.ok(t1DetailCalls.length >= 1, '缺图补全走 ac=detail&ids=');

  // 详情：T1 首选 ac=detail 保留相对播放值；T0 首选 ac=detail 且解析 XML 线路
  const detail = await film.detail({ siteId: byName['备份T1'].id, videoId: '101' });
  assert.equal(detail.lines[0].episodes.length, 3);
  assert.equal(detail.lines[0].episodes[1].url, 'token=abc');
  const t0detail = await film.detail({ siteId: byName['备份T0'].id, videoId: '77' });
  assert.equal(t0detail.name, 'XML片子');
  assert.equal(t0detail.lines[0].episodes[0].url, 'https://cdn.test/b.m3u8');
  // T0 搜索优先 ac=list&wd=
  const t0found = await film.search({ keyword: 'XML', scope: 'site', page: 1, siteId: byName['备份T0'].id });
  assert.equal(t0found.groups[0].ok, true);
  assert.ok(calls.some((call) => call.url.startsWith('https://xcam.test/') && call.ac === 'list' && call.wd === 'XML'), 'T0 搜索使用 ac=list&wd=');

  // 播放：直链 mp4
  const ep0 = await film.play({ siteId: byName['备份T1'].id, videoId: '101', lineIndex: 0, episodeIndex: 0 });
  assert.equal(ep0.kind, 'direct');
  assert.equal(film.sessionCount(), 1);
  // 播放：json: 接口把 token 解析成真实 m3u8
  const ep1 = await film.play({ siteId: byName['备份T1'].id, videoId: '101', lineIndex: 0, episodeIndex: 1 });
  assert.equal(ep1.kind, 'hls');
  assert.ok(calls.some((call) => call.url === 'https://parse.test/j?token=abc'), 'json: 解析请求为 playUrl 去前缀 + 播放值');
  // 播放：json: 接口返回的是网页（无媒体扩展名，嗅探为 text/html）→ 明确报暂不支持解析器
  await assert.rejects(film.play({ siteId: byName['备份T1'].id, videoId: '101', lineIndex: 0, episodeIndex: 2 }), /需要播放解析器嗅探/);
  // 播放：T0 + 非 json: 的 playUrl（拼接后返回网页）→ 同样明确报错而不是把 HTML 当视频
});

test('zyfun 站点（非备份）：searchable 别名、type 缺省为 T1、playUrl 拼接后返回网页时拒绝播放', async () => {
  const store = { value: null };
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    calls.push(url.toString());
    if (url.hostname === 't1.test') {
      return new Response(JSON.stringify({ list: [{ vod_id: '1', vod_name: '测试片', vod_play_from: '线路', vod_play_url: '第1集$/play/xyz' }] }), { status: 200 });
    }
    if (url.hostname === 'page.test') return new Response('<html>page</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    throw new Error(`unexpected ${url}`);
  };
  const film = createFilmEngine({ load: async () => store.value, save: async (v) => { store.value = v; }, fetchImpl, timeoutMs: 3000 });
  const res = await film.dispatch({ type: 'source.import', input: { text: JSON.stringify({ site: [{ name: '老站点', api: 'https://t1.test/api', playUrl: 'https://page.test/?url=', searchable: false }] }) } });
  const site = res.state.sources[0];
  assert.equal(site.type, 1, 'type 缺省 T1');
  assert.equal(site.search, false, 'searchable:false 被识别为不参与搜索');
  assert.equal(site.isActive, true);
  const detail = await film.detail({ siteId: site.id, videoId: '1' });
  assert.equal(detail.lines[0].episodes[0].url, '/play/xyz', '配置了 playUrl 时保留相对播放值');
  await assert.rejects(film.play({ siteId: site.id, videoId: '1', lineIndex: 0, episodeIndex: 0 }), /需要播放解析器嗅探/);
  assert.ok(calls.includes('https://page.test/?url=/play/xyz'), '非 json: 的 playUrl 与播放值拼接');
});

test('播放页 HTML 内嵌 m3u8：嗅探并校验后可按 HLS 线路播放', async () => {
  const store = { value: null };
  const fetchImpl = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 't1.test') {
      return new Response(JSON.stringify({ list: [{ vod_id: '7', vod_name: '测试片', vod_play_from: 'yun', vod_play_url: '第1集$/play/abc' }] }), { status: 200 });
    }
    if (url.hostname === 'page.test') {
      return new Response('<html><script>var p={"url":"https:\\/\\/cdn.test\\/v\\/abc\\/index.m3u8"}</script></html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (url.hostname === 'cdn.test' && url.pathname.endsWith('/index.m3u8')) {
      return new Response('#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:10,\nseg0.ts\n', { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
    }
    throw new Error(`unexpected ${url}`);
  };
  const film = createFilmEngine({ load: async () => store.value, save: async (v) => { store.value = v; }, fetchImpl, timeoutMs: 3000 });
  const res = await film.dispatch({ type: 'source.import', input: { text: JSON.stringify({ site: [{ name: '嗅探站', api: 'https://t1.test/api', playUrl: 'https://page.test/?url=' }] }) } });
  const site = res.state.sources.find((s) => s.name === '嗅探站');
  const play = await film.play({ siteId: site.id, videoId: '7', lineIndex: 0, episodeIndex: 0 });
  assert.equal(play.kind, 'hls', '内嵌 index.m3u8 的播放页被识别为 HLS 线路');
  const played = await film.serve(new URL(play.url, 'http://x.test').pathname, {});
  assert.equal(played.status, 200);
  assert.match(String(played.body), /#EXTM3U/);
});

test('影视引擎：导出站点备份保留配置、启用状态与当前站点，并可在新实例中恢复', async () => {
  const store = createStore();
  const clock = 1700000000000;
  const offline = async () => { throw new Error('导出导入测试不应访问上游'); };
  const film = createFilmEngine({ load: async () => store.value, save: async (value) => { store.value = value; }, fetchImpl: offline, now: () => clock });
  await assert.rejects(() => film.exportSites(), /还没有可导出的影视站点/);

  const custom = {
    name: '自定义站', api: 'https://custom.test/api', type: 1, group: '测试分组', search: false,
    playUrl: 'json:https://custom.test/play', ext: { token: 'x', a: 1 }, categories: '电影,剧集',
  };
  const imported = await film.dispatch({ type: 'source.import', input: { text: JSON.stringify({ site: [...SITE_CONFIG.site, custom] }) } });
  assert.equal(imported.state.sources.length, 5);
  const byName = Object.fromEntries(imported.state.sources.map((site) => [site.name, site]));
  await film.dispatch({ type: 'source.toggle', id: byName['T0源'].id, enabled: false });
  await film.dispatch({ type: 'settings.update', settings: { currentSiteId: byName['自定义站'].id, scope: 'all' } });

  const backup = await film.exportSites();
  assert.equal(backup.format, 'audiocinema-film-sites');
  assert.equal(backup.version, 1);
  assert.equal(backup.exportedAt, new Date(clock).toISOString());
  assert.equal(backup.currentSiteId, byName['自定义站'].id);
  assert.equal(backup.sites.length, 5);
  const exportedCustom = backup.sites.find((site) => site.name === '自定义站');
  assert.equal(exportedCustom.id, byName['自定义站'].id);
  assert.equal(exportedCustom.api, 'https://custom.test/api');
  assert.equal(exportedCustom.playUrl, 'json:https://custom.test/play');
  assert.equal(exportedCustom.search, false);
  assert.equal(exportedCustom.group, '测试分组');
  assert.equal(exportedCustom.ext, JSON.stringify(custom.ext));
  assert.equal(exportedCustom.categories, '电影,剧集');
  assert.equal(exportedCustom.isActive, true);
  const exportedDisabled = backup.sites.find((site) => site.name === 'T0源');
  assert.equal(exportedDisabled.isActive, false, '停用状态随备份保存');
  assert.equal(exportedDisabled.type, 0);
  assert.equal(backup.sites.find((site) => site.name === '脚本源').isActive, false);

  const targetStore = createStore();
  const target = createFilmEngine({ load: async () => targetStore.value, save: async (value) => { targetStore.value = value; }, fetchImpl: offline, now: () => clock + 5000 });
  const restored = await target.dispatch({ type: 'source.import', input: { text: JSON.stringify(backup) } });
  assert.equal(restored.state.sources.length, 5);
  const restoredByName = Object.fromEntries(restored.state.sources.map((site) => [site.name, site]));
  for (const name of ['T1源', 'T0源', '脚本源', '故障源', '自定义站']) {
    assert.equal(restoredByName[name].id, byName[name].id, `${name} 的稳定 id 保持一致`);
  }
  assert.equal(restoredByName['T0源'].isActive, false);
  assert.equal(restoredByName['T0源'].type, 0);
  assert.equal(restoredByName['T0源'].supported, true);
  assert.equal(restoredByName['脚本源'].supported, false);
  assert.equal(restoredByName['脚本源'].isActive, false);
  assert.equal(restoredByName['自定义站'].search, false);
  assert.equal(restoredByName['自定义站'].playUrl, 'json:https://custom.test/play');
  assert.equal(restoredByName['自定义站'].group, '测试分组');
  assert.equal(restoredByName['自定义站'].ext, JSON.stringify(custom.ext));
  assert.equal(restoredByName['自定义站'].categories, '电影,剧集');
  assert.equal(restored.state.settings.currentSiteId, byName['自定义站'].id, '备份时的当前站点被恢复');
  assert.deepEqual((await target.exportSites()).sites, backup.sites, '再次导出得到相同配置');

  const again = await target.dispatch({ type: 'source.import', input: { text: JSON.stringify(backup) } });
  assert.equal(again.state.sources.length, 5, '重复导入备份不会追加重复站点');
  await assert.rejects(() => target.dispatch({ type: 'source.import', input: { text: JSON.stringify({ format: 'audiocinema-film-sites', version: 1, sites: [] }) } }), /配置里没有站点/);
  assert.equal((await target.state()).sources.length, 5);
});

test('停用当前站点后首页和搜索一致，首页分类与推荐只请求一次', async () => {
  const calls = [];
  const film = createFilmEngine({ load: () => null, save: () => {}, fetchImpl: cdnFetchAware(calls) });
  const { state } = await film.dispatch({ type: 'source.import', input: {
    text: JSON.stringify({ site: SITE_CONFIG.site.slice(0, 2) }),
  } });
  const [a, b] = state.sources;
  await film.dispatch({ type: 'source.toggle', id: a.id, enabled: false });
  assert.equal((await film.state()).settings.currentSiteId, b.id);
  assert.equal((await film.home()).siteId, b.id);
  assert.equal(calls.filter(call => call.url.includes('ac=class')).length, 1);
  assert.equal((await film.search({ keyword: '测试', scope: 'site', page: 1 })).groups[0].siteId, b.id);
  await assert.rejects(film.dispatch({ type: 'settings.update', settings: { currentSiteId: a.id } }), /已停用/);
  await film.dispatch({ type: 'source.toggle', id: b.id, enabled: false });
  assert.equal((await film.state()).settings.currentSiteId, null);
});

test('长 HLS 清单首尾可读，拒绝超限清单时旧地址仍有效', async () => {
  const base = cdnFetchAware([]);
  let count = 4001;
  const film = createFilmEngine({ load: () => null, save: () => {}, fetchImpl: (url, init) => {
    if (!String(url).endsWith('/hls/101/index.m3u8')) return base(url, init);
    const segments = Array.from({ length: count }, (_, i) => '#EXTINF:3,\ns' + i + '.ts');
    return new Response(['#EXTM3U', '#EXT-X-TARGETDURATION:3', ...segments, '#EXT-X-ENDLIST'].join('\n'),
      { headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } });
  } });
  const { state } = await film.dispatch({ type: 'source.import', input: { text: JSON.stringify(SITE_CONFIG) } });
  const play = await film.play({ siteId: state.sources[0].id, videoId: '101', lineIndex: 0, episodeIndex: 0 });
  const result = await film.serve(play.url);
  const paths = result.body.split('\n').filter(line => line.startsWith('/'));
  assert.equal(paths.length, count);
  assert.equal((await film.serve(paths[0])).status, 200);
  assert.equal((await film.serve(paths.at(-1))).status, 200);
  count = 9000;
  assert.equal((await film.serve(play.url)).status, 502);
  assert.equal((await film.serve(paths[0])).status, 200);
});
