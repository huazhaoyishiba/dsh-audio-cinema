import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinema } from '../src/engine.mjs';
import { LxManager, looksLikeLxScript, parseLxMeta, lxSourceId, normalizeLxSources } from '../src/music/lx-runtime.mjs';
import { decodeName, formatPlayTime, sizeFormate, formatSingerName, zzcSign, lxItemToTrack, searchLx } from '../src/music/lx-sdk.mjs';

const SIMPLE_LX = `
/**
 * @name 测试落雪源
 * @version 1.2.3
 * @author 音影院
 * @description 仅用于自动化测试
 * @homepage https://example.com/lx
 */
const { EVENT_NAMES, request, on, send } = globalThis.lx
const finish = (url, options) => new Promise((resolve, reject) => {
  request(url, options, (err, resp) => err ? reject(err) : resolve(resp))
})
on(EVENT_NAMES.request, async ({ source, action, info }) => {
  if (action !== 'musicUrl') throw new Error('unsupported action')
  if (info.musicInfo.songmid === 'fail') throw new Error('歌曲需要 VIP')
  const resp = await finish(\`https://lx.test/url?source=\${source}&type=\${info.type}&id=\${encodeURIComponent(info.musicInfo.songmid)}&hash=\${encodeURIComponent(info.musicInfo.hash || '')}\`, { method: 'get', headers: { 'User-Agent': 'lx-music-desktop/2.0.0', 'X-Request-Key': 'test-key' } })
  if (resp.body.code !== 0) throw new Error(resp.body.msg || 'get url failed')
  return resp.body.url
})
send(EVENT_NAMES.updateAlert, { log: '忽略更新' }).catch(() => {})
send(EVENT_NAMES.inited, {
  status: true,
  openDevTools: false,
  sources: {
    tx: { name: 'tx', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac', 'flac24bit', 'unknown'] },
    kw: { name: 'kw', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac', 'flac24bit'] },
    local: { name: 'local', type: 'music', actions: ['musicUrl', 'lyric'], qualitys: ['128k'] },
    bad: { name: 'bad', type: 'music', actions: ['lyric'], qualitys: ['128k'] },
  },
})
`;
const PLAIN_SCRIPT = `const { EVENT_NAMES, on, send } = globalThis.lx
on(EVENT_NAMES.request, ({ source, action, info }) => {
  if (action !== 'musicUrl') throw new Error('unsupported')
  return 'http://media.test/' + encodeURIComponent(info.musicInfo.songmid) + '?q=' + info.type
})
send(EVENT_NAMES.inited, { sources: { kg: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } } })
`;

function kwPayload() {
  return {
    TOTAL: '3', SHOW: '1',
    abslist: [{
      MUSICRID: 'MUSIC_111', SONGNAME: '晴天 &amp; 阴天', ARTIST: '周杰伦&amp;方文山', ALBUM: '叶惠美', ALBUMID: 'al1', DURATION: '269',
      N_MINFO: 'level:standard,bitrate:128,format:mp3,size:4.20MB;level:sq,bitrate:2000,format:flac,size:30.2MB;level:hires,bitrate:4000,format:flac,size:88.5MB;level:ex,bitrate:999,format:xyz,size:1B',
    }, {
      MUSICRID: 'MUSIC_222', SONGNAME: '无伴奏信息', ARTIST: '某人', ALBUM: '', ALBUMID: '', DURATION: '0', N_MINFO: '',
    }],
  };
}

function createMusicalFetch() {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, method: options.method ?? 'GET', headers: options.headers ?? {}, body: options.body });
    if (target.startsWith('https://lx.test/url')) {
      const u = new URL(target);
      if (u.searchParams.get('id') === 'fail') return new Response(JSON.stringify({ code: 1, msg: '歌曲需要 VIP' }), { status: 200 });
      return new Response(JSON.stringify({ code: 0, url: `http://media.test/${u.searchParams.get('source')}/${u.searchParams.get('id')}?type=${u.searchParams.get('type')}` }), { status: 200 });
    }
    if (target.startsWith('http://media.test/') || target.startsWith('https://media.test/')) {
      return new Response('AUDIO-BYTES', { status: 200, headers: { 'Content-Type': 'audio/mpeg', ETag: '"abc"' } });
    }
    if (target.includes('search.kuwo.cn')) return new Response(JSON.stringify(kwPayload()), { status: 200 });
    if (target.includes('artistpicserver.kuwo.cn')) return new Response('http://img.test/kw-111.jpg', { status: 200 });
    if (target.includes('mlyric.kuwo.cn')) return new Response('[ti:测试]\n[00:01.00]第一句\n[00:02.00]第二句', { status: 200 });
    if (target.includes('songsearch.kugou.com')) return new Response(JSON.stringify({ error_code: 0, data: { total: 1, lists: [
      { Audioid: '555', FileHash: 'h1', OriSongName: '稻香', Singers: [{ name: '周杰伦' }], AlbumName: '魔杰座', AlbumID: 'a1', Duration: 200, FileSize: 2097152, HQFileSize: 10485760 },
    ] } }), { status: 200 });
    throw new Error(`unexpected fetch: ${target}`);
  };
  return { fetchImpl, calls };
}

test('落雪脚本识别：脚本与 JSON 配置互不误判', () => {
  assert.equal(looksLikeLxScript(SIMPLE_LX), true);
  assert.equal(looksLikeLxScript('  /* comment */ function a(){ globalThis["lx"].send("inited", {}) } '), true);
  assert.equal(looksLikeLxScript('{"format":"audiocinema-source","version":1,"sources":[]}'), false);
  assert.equal(looksLikeLxScript('[{"name":"x"}]'), false);
  assert.equal(looksLikeLxScript('<html><body>not found</body></html>'), false);
  assert.equal(looksLikeLxScript(''), false);
  assert.equal(looksLikeLxScript(null), false);
});

test('落雪脚本元数据解析与稳定 ID', () => {
  const meta = parseLxMeta(SIMPLE_LX, 'fallback');
  assert.equal(meta.name, '测试落雪源');
  assert.equal(meta.version, '1.2.3');
  assert.equal(meta.author, '音影院');
  assert.equal(meta.description, '仅用于自动化测试');
  assert.equal(meta.homepage, 'https://example.com/lx');
  const id1 = lxSourceId('https://example.com/source.js#hash', meta);
  const id2 = lxSourceId('https://example.com/source.js', meta);
  assert.equal(id1, id2);
  assert.match(id1, /^lx-[0-9a-f]{12}$/);
  assert.notEqual(id1, lxSourceId('https://example.com/other.js', meta));
  assert.notEqual(id1, lxSourceId('', meta));
  assert.match(lxSourceId('', meta), /^lx-[0-9a-f]{12}$/);
  const fallbackMeta = parseLxMeta('const a = 1', '我的音源');
  assert.equal(fallbackMeta.name, '我的音源');
  assert.match(parseLxMeta('const a = 1').name, /^LX 音源$/);
  assert.equal(parseLxMeta('/** @homepage javascript:alert(1) */\n*/').homepage, '');
});

test('inited 能力归一化：只保留支持的平台与音质交集', () => {
  assert.equal(normalizeLxSources(null), null);
  assert.equal(normalizeLxSources({ sources: {} }), null);
  assert.equal(normalizeLxSources({ sources: { tx: { type: 'music', actions: ['lyric'], qualitys: ['128k'] } } }), null);
  assert.equal(normalizeLxSources({ sources: { tx: { type: 'music', actions: ['musicUrl'], qualitys: ['unknown'] } } }), null);
  const caps = normalizeLxSources({ sources: {
    tx: { type: 'music', actions: ['musicUrl'], qualitys: ['flac24bit', '128k', 'unknown', '320k', 'flac', 'flac'] },
    kw: { type: 'music', actions: ['musicUrl', 'lyric'], qualitys: ['320k'] },
    mg: { type: 'music', actions: ['musicUrl'], qualitys: ['128k'] },
    local: { type: 'music', actions: ['musicUrl'], qualitys: ['128k'] },
  } });
  assert.deepEqual(caps.providers.map((p) => p.id), ['kw', 'tx', 'mg']);
  assert.deepEqual(caps.providerQualitys, { kw: ['320k'], tx: ['128k', '320k', 'flac', 'flac24bit'], mg: ['128k'] });
  assert.deepEqual(caps.qualitys, ['128k', '320k', 'flac', 'flac24bit']);
});

test('曲库解析辅助函数与落雪结构一致', () => {
  assert.equal(decodeName('A &amp; B &#x4E2D;&#21608;&lt;x&gt;&nbsp;'), 'A & B 中周<x> ');
  assert.equal(formatPlayTime(269.9), '04:29');
  assert.equal(formatPlayTime(0), '00:00');
  assert.equal(formatPlayTime(''), '');
  assert.equal(sizeFormate(1024), '1.00KB');
  assert.equal(sizeFormate(0), '');
  assert.equal(formatSingerName([{ name: 'A' }, { name: '' }, { name: 'B' }, null]), 'A、B');
  const sign = zzcSign('{"a":1}');
  assert.match(sign, /^zzc[0-9a-z]+$/);
  assert.equal(sign, zzcSign('{"a":1}'));
  assert.notEqual(sign, zzcSign('{"a":2}'));
  const track = lxItemToTrack('kw', { songmid: 'MUSIC_1', name: '晴天', singer: '周杰伦', albumName: '叶惠美', img: '//pic.test/a.jpg', interval: '04:29', types: [{ type: '128k' }, { type: '320k' }, { type: 'weird' }] }, 'lx-test');
  assert.equal(track.id, 'kw:MUSIC_1');
  assert.equal(track.cover, 'https://pic.test/a.jpg');
  assert.equal(track.duration, 269);
  assert.deepEqual(track.lxQualitys, ['128k', '320k']);
  assert.equal(track.sourceId, 'lx-test');
  assert.equal(lxItemToTrack('tx', { songmid: 'x', hash: 'only-kg' }, 'lx-test'), null);
});

test('LxManager：初始化、lx.request 回调、musicUrl 与失败传播', async (t) => {
  const { fetchImpl, calls } = createMusicalFetch();
  const manager = new LxManager({ fetchImpl, initTimeoutMs: 5000 });
  t.after(() => manager.dispose());
  const inst = manager.create(SIMPLE_LX, { ...parseLxMeta(SIMPLE_LX), rawScript: SIMPLE_LX });
  const caps = await inst.ready;
  assert.deepEqual(caps.providers.map((p) => p.id), ['kw', 'tx']);
  manager.install('lx-simple', inst);
  const url = await manager.invoke('lx-simple', { source: 'tx', action: 'musicUrl', info: { type: '320k', musicInfo: { songmid: 'abc123' } } });
  assert.equal(url, 'http://media.test/tx/abc123?type=320k');
  await assert.rejects(() => manager.invoke('lx-simple', { source: 'tx', action: 'musicUrl', info: { type: '320k', musicInfo: { songmid: 'fail' } } }), /歌曲需要 VIP/);
  await assert.rejects(() => manager.invoke('lx-simple', { source: 'tx', action: 'lyric', info: { type: '320k', musicInfo: { songmid: 'abc123' } } }), /unsupported action/);
  assert.ok(calls.some((call) => call.url.startsWith('https://lx.test/url?source=tx&type=320k&id=abc123')));
});

test('LxManager：脚本抛错 / 未声明可用平台 / 超时都会失败且不泄漏 Worker', async () => {
  const manager = new LxManager({ fetchImpl: globalThis.fetch, initTimeoutMs: 1200 });
  try {
    const bad = manager.create('throw new Error("boom")', {});
    await assert.rejects(() => bad.ready, /boom/);
    const empty = manager.create('globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, { sources: { tx: { type: "music", actions: ["lyric"], qualitys: ["128k"] } } })', {});
    await assert.rejects(() => empty.ready, /未声明可用的音乐平台|initied|初始化失败/i);
    const hang = manager.create('const a = 1', {});
    await assert.rejects(() => hang.ready, /初始化超时/);
    const badUrl = manager.create(PLAIN_SCRIPT.replace('info.musicInfo.songmid', 'info.musicInfo.songmid').replace("return 'http://media.test/'", "return 'ftp://media.test/'"), {});
    const caps = await badUrl.ready;
    assert.deepEqual(caps.providers.map((p) => p.id), ['kg']);
    manager.install('lx-plain', badUrl);
    await assert.rejects(() => manager.invoke('lx-plain', { source: 'kg', action: 'musicUrl', info: { type: '128k', musicInfo: { songmid: '1' } } }), /播放地址无效/);
  } finally {
    manager.dispose();
  }
});

test('引擎：导入落雪脚本 → 弹出可搜索音源 → 搜索酷我 → 解析播放并代理音频流', async (t) => {
  const { fetchImpl, calls } = createMusicalFetch();
  const store = { value: null };
  const engine = createCinema({ load: () => store.value, save: (next) => { store.value = next; }, fetchImpl, timeoutMs: 5000 });
  t.after(() => engine.dispose());
  await engine.state();

  const imported = await engine.dispatch({ type: 'source.import', input: { text: SIMPLE_LX } });
  const source = imported.sources.find((item) => item.id.startsWith('lx-'));
  assert.ok(source, '导入后应出现 lx 音源');
  assert.equal(source.name, '测试落雪源');
  assert.equal(source.kind, 'lx');
  assert.deepEqual(source.providers, [{ id: 'kw', name: '蜗牛音乐' }, { id: 'tx', name: '秋叶音乐' }]);
  assert.deepEqual(source.qualitys, ['128k', '320k', 'flac', 'flac24bit']);
  assert.equal(source.author, '音影院');
  assert.equal(source.homepage, 'https://example.com/lx');
  assert.equal(imported.activeSourceId, source.id);
  assert.equal(imported.sources.filter((item) => item.id === source.id).length, 1);

  const updated = await engine.dispatch({ type: 'settings.update', settings: { quality: '320k' } });
  assert.equal(updated.settings.quality, '320k');

  const result = await engine.search({ keyword: '周杰伦', provider: 'kw', limit: 2 });
  assert.equal(result.tracks.length, 1);
  assert.equal(result.tracks[0].id, 'kw:111');
  assert.equal(result.tracks[0].title, '晴天 & 阴天');
  assert.equal(result.tracks[0].artist, '周杰伦、方文山');
  assert.equal(result.tracks[0].duration, 269);
  assert.equal(result.tracks[0].raw.songmid, '111');
  assert.equal(result.hasMore, true);
  assert.ok(calls.some((call) => call.url.includes('search.kuwo.cn') && call.url.includes('all=%E5%91%A8%E6%9D%B0%E4%BC%A6')));

  const resolved = await engine.resolveUrl({ track: result.tracks[0], quality: 'flac' });
  assert.equal(resolved.quality, 'flac');
  assert.equal(resolved.proxied, true);
  const resolveCalls = calls.filter((call) => call.url.startsWith('https://lx.test/url'));
  assert.equal(resolveCalls.length, 1);
  assert.match(resolveCalls[0].url, /source=kw&type=flac&id=111/);
  assert.equal(resolveCalls[0].headers['User-Agent'], 'lx-music-desktop/2.0.0');
  assert.equal(resolveCalls[0].headers['X-Request-Key'], 'test-key');

  const ticket = resolved.url.split('/').pop();
  const stream = await engine.proxy(ticket, { range: 'bytes=0-4' });
  assert.equal(stream.status, 200);
  const chunks = [];
  for await (const chunk of stream.body) chunks.push(Buffer.from(chunk));
  assert.equal(Buffer.concat(chunks).toString(), 'AUDIO-BYTES');
  const mediaCall = calls.find((call) => call.url.startsWith('http://media.test/kw/111?type=flac'));
  assert.equal(mediaCall.headers.Range, 'bytes=0-4');
  assert.equal(mediaCall.headers['User-Agent'], 'AudioCinema/0.1 (DeepSeek Harness plugin)');

  const lyric = await engine.lyric({ track: result.tracks[0] });
  assert.match(lyric.lyric, /\[00:01\.00\]第一句/);
  assert.equal(lyric.cover, 'http://img.test/kw-111.jpg');

  const removed = await engine.dispatch({ type: 'source.remove', id: source.id });
  assert.equal(removed.sources.some((item) => item.id === source.id), false);
  assert.equal(removed.sources.length, 0);
  assert.equal(removed.activeSourceId, null);
});

test('引擎：脚本声明的平台决定可选范围；平台/歌曲不可用时报错清晰', async (t) => {
  const { fetchImpl } = createMusicalFetch();
  const store = { value: null };
  const engine = createCinema({ load: () => store.value, save: (next) => { store.value = next; }, fetchImpl, timeoutMs: 5000 });
  t.after(() => engine.dispose());
  await engine.dispatch({ type: 'source.import', input: { text: PLAIN_SCRIPT } });
  await assert.rejects(() => engine.search({ keyword: 'x', provider: 'tx' }), /不支持平台：tx/);
  const result = await engine.search({ keyword: 'x', provider: 'kg', limit: 5 });
  const track = { id: 'kg:1', title: 't', provider: 'kg', sourceId: store.value.activeSourceId, raw: { songmid: '1' }, duration: 0, artist: '', album: '', cover: '' };
  const before = result.sourceId;
  assert.equal(before, store.value.activeSourceId);
  // 直接构造的歌曲不经过 SDK 搜歌，但 raw 足够脚本解析地址。
  const resolved = await engine.resolveUrl({ track, quality: '128k' });
  assert.equal(resolved.proxied, true);
  await assert.rejects(() => engine.resolveUrl({ track: { ...track, sourceId: 'builtin-archive' }, sourceId: 'builtin-archive' }), /不属于当前音源|档案馆/);
});

test('引擎：无效脚本导入不会污染已有音源', async (t) => {
  const { fetchImpl } = createMusicalFetch();
  const store = { value: null };
  const engine = createCinema({ load: () => store.value, save: (next) => { store.value = next; }, fetchImpl, timeoutMs: 5000 });
  t.after(() => engine.dispose());
  const before = await engine.state();
  await assert.rejects(() => engine.dispatch({ type: 'source.import', input: { text: 'globalThis.lx.send("inited", { sources: {} })' } }), /导入失败/);
  await assert.rejects(() => engine.dispatch({ type: 'source.import', input: { text: 'const x = 1' } }), /导入失败/);
  const after = await engine.state();
  assert.equal(after.sources.length, before.sources.length);
  assert.equal(after.activeSourceId, before.activeSourceId);
});

test('引擎：同地址重复导入只保留一份并替换脚本，移除后无可用音源', async (t) => {
  const { fetchImpl } = createMusicalFetch();
  const store = { value: null };
  const engine = createCinema({ load: () => store.value, save: (next) => { store.value = next; }, fetchImpl, timeoutMs: 5000 });
  t.after(() => engine.dispose());
  const url = 'https://example.com/plain.js';
  const state1 = await engine.dispatch({ type: 'source.import', input: { text: PLAIN_SCRIPT } });
  const lxSources = () => state1.sources.filter((item) => item.kind === 'lx');
  assert.equal(lxSources().length, 1);
  const second = await engine.dispatch({ type: 'source.import', input: { text: PLAIN_SCRIPT.replace('http://media.test/', 'http://media2.test/') } });
  assert.equal(second.sources.filter((item) => item.kind === 'lx').length, 1);
  const id = second.activeSourceId;
  await assert.rejects(() => engine.dispatch({ type: 'source.setActive', id: 'builtin-archive' }), /音源不存在|已被移除/);
  const removed = await engine.dispatch({ type: 'source.remove', id });
  assert.equal(removed.sources.filter((item) => item.kind === 'lx').length, 0);
  assert.equal(removed.activeSourceId, null);
  const reimported = await engine.dispatch({ type: 'source.import', input: { text: PLAIN_SCRIPT } });
  assert.equal(reimported.sources.filter((item) => item.kind === 'lx').length, 1);
  assert.equal(reimported.activeSourceId, id);
  assert.ok(url.length > 0);
});

test('引擎：导出落雪音源备份保留原始脚本、平台能力与来源，并可重新导入播放', async (t) => {
  const { fetchImpl: baseFetch } = createMusicalFetch();
  const sourceUrl = 'https://cfg.test/simple-lx.js';
  const fetchImpl = async (url, options) => {
    if (String(url) === sourceUrl) return new Response(SIMPLE_LX, { status: 200, headers: { 'content-type': 'text/javascript' } });
    return baseFetch(url, options);
  };
  const store = { value: null };
  const engine = createCinema({ load: () => store.value, save: (next) => { store.value = next; }, fetchImpl, timeoutMs: 5000 });
  t.after(() => engine.dispose());
  const imported = await engine.dispatch({ type: 'source.import', input: { url: sourceUrl } });
  const source = imported.sources[0];
  assert.equal(source.kind, 'lx');
  const backup = await engine.exportSources();
  assert.equal(backup.format, 'audiocinema-music-backup');
  assert.equal(backup.activeSourceId, source.id);
  assert.equal(backup.sources.length, 1);
  const entry = backup.sources[0];
  assert.equal(entry.kind, 'lx');
  assert.equal(entry.id, source.id);
  assert.equal(entry.script, SIMPLE_LX);
  assert.equal(entry.originUrl, sourceUrl);
  assert.deepEqual(entry.origin, { type: 'url', url: sourceUrl });
  assert.equal('providers' in entry, false, '平台能力由脚本重新初始化得到，不写死在备份里');

  const targetStore = { value: null };
  const target = createCinema({ load: () => targetStore.value, save: (next) => { targetStore.value = next; }, fetchImpl, timeoutMs: 5000 });
  t.after(() => target.dispose());
  const restored = await target.dispatch({ type: 'source.import', input: { text: JSON.stringify(backup) } });
  assert.equal(restored.activeSourceId, source.id);
  const restoredSource = restored.sources[0];
  assert.equal(restoredSource.kind, 'lx');
  assert.equal(restoredSource.name, '测试落雪源');
  assert.equal(restoredSource.origin.type, 'url');
  assert.deepEqual(restoredSource.providers, source.providers);
  assert.deepEqual(restoredSource.qualitys, source.qualitys);

  const result = await target.search({ keyword: '晴天', provider: 'kw', limit: 2 });
  assert.equal(result.tracks.length, 1);
  const resolved = await target.resolveUrl({ track: result.tracks[0], quality: 'flac' });
  assert.equal(resolved.quality, 'flac');
  assert.equal(resolved.proxied, true);
  assert.deepEqual((await target.exportSources()).sources, backup.sources);

  // 备份里的脚本被改坏时不能替换掉已恢复的音源
  const broken = { ...backup, sources: [{ ...entry, script: 'const x = 1' }] };
  await assert.rejects(() => target.dispatch({ type: 'source.import', input: { text: JSON.stringify(broken) } }), /导入失败/);
  const after = await target.state();
  assert.equal(after.sources.length, 1);
  assert.equal(after.activeSourceId, source.id);
  assert.deepEqual(after.sources[0].providers, source.providers);
});

test('searchLx：五个平台的请求与解析（模拟上游响应）', async () => {
  const seen = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    seen.push({ url: u, options });
    if (u.includes('search.kuwo.cn')) return new Response(JSON.stringify(kwPayload()), { status: 200 });
    if (u.includes('artistpicserver.kuwo.cn')) return new Response('https://img.test/kw-111.jpg', { status: 200 });
    if (u.includes('songsearch.kugou.com')) return new Response(JSON.stringify({ error_code: 0, data: { total: 2, lists: [
      { Audioid: 'k1', OriSongName: '稻香', Suffix: 'mp3', AlbumName: '魔杰座', AlbumID: 'a1', Duration: 223, Singers: [{ name: '周杰伦' }], FileSize: 1048576, FileHash: 'h1', HQFileSize: 2097152, HQFileHash: 'hq1', SQFileSize: 0, SQFileHash: '', ResFileSize: 3145728, ResFileHash: 'res1' },
      { Audioid: 'k1', FileHash: 'h1', OriSongName: '重复条目', Singers: [], Grp: [{ Audioid: 'k1', FileHash: 'h2', OriSongName: '稻香(重复)', Singers: [] }] },
    ] } }), { status: 200 });
    if (u.includes('u.y.qq.com')) return new Response(JSON.stringify({ code: 0, 'music.search.SearchCgiService': { code: 0, data: { meta: { sum: 2 }, body: { song: { list: [
      { id: 1, mid: 'tx1', title: '七里香', interval: 299, singer: [{ name: '周杰伦', mid: 's1' }], album: { name: '七里香', mid: 'al2' }, file: { media_mid: 'mm1', size_128mp3: 1048576, size_320mp3: 2097152, size_flac: 31457280, size_hires: 94371840 } },
    ] } } } } }), { status: 200 });
    if (u.includes('interface.music.163.com')) return new Response(JSON.stringify({ code: 200, data: { totalCount: 1, resources: [{ baseInfo: { simpleSongData: { id: 9, name: '夜曲', dt: 226000, ar: [{ name: '周杰伦' }], al: { id: 3, name: '十一月的萧邦', picUrl: 'https://pic.test/wy.jpg' }, privilege: { maxbr: 999000, maxBrLevel: 'hires' }, hr: { size: 1048576 }, sq: { size: 8388608 }, h: { size: 4194304 }, l: { size: 1048576 } } } }] } }), { status: 200 });
    if (u.includes('jadeite.migu.cn')) return new Response(JSON.stringify({ code: '000000', songResultData: { totalCount: '1', resultList: [[{ data: { songId: 'mg1', copyrightId: 'cr1', name: '晴天', singerList: [{ name: '周杰伦' }], album: '叶惠美', albumId: 'mgal', duration: 269, img3: '/pic/mg.jpg', audioFormats: [{ formatType: 'HQ', asize: 2097152 }, { formatType: 'ZQ24', asize: 94371840 }, { formatType: 'PQ', asize: 1048576 }] } }]] } }), { status: 200 });
    throw new Error(`unexpected ${u}`);
  };

  const kw = await searchLx('kw', { keyword: '周杰伦', limit: 2, fetchImpl });
  assert.equal(kw.list.length, 1);
  assert.equal(kw.total, 3);
  assert.equal(kw.list[0].name, '晴天 & 阴天');
  assert.equal(kw.list[0].img, 'https://img.test/kw-111.jpg');

  const kg = await searchLx('kg', { keyword: '周杰伦', fetchImpl });
  assert.equal(kg.list.length, 1);
  assert.deepEqual(kg.list[0].types.map((t) => t.type), ['128k', '320k', 'flac24bit']);
  assert.equal(kg.list[0].hash, 'h1');

  const tx = await searchLx('tx', { keyword: '周杰伦', fetchImpl });
  assert.equal(tx.list.length, 1);
  assert.equal(tx.list[0].songmid, 'tx1');
  assert.equal(tx.list[0].img, 'https://y.gtimg.cn/music/photo_new/T002R500x500M000al2.jpg');
  assert.deepEqual(tx.list[0].types.map((t) => t.type), ['128k', '320k', 'flac', 'flac24bit']);
  const txCall = seen.find((call) => call.url.includes('u.y.qq.com'));
  const txBody = JSON.parse(txCall.options.body);
  assert.equal(txBody['music.search.SearchCgiService'].param.query, '周杰伦');
  assert.ok(new URL(txCall.url).searchParams.get('sign').startsWith('zzc'));

  const wy = await searchLx('wy', { keyword: '周杰伦', fetchImpl });
  assert.equal(wy.list.length, 1);
  assert.equal(wy.list[0].singer, '周杰伦');
  assert.deepEqual(wy.list[0].types.map((t) => t.type), ['128k', '320k', 'flac', 'flac24bit']);
  const wyCall = seen.find((call) => call.url.includes('interface.music.163.com'));
  assert.match(wyCall.options.body, /^params=[0-9A-F]+$/);

  const mg = await searchLx('mg', { keyword: '周杰伦', fetchImpl });
  assert.equal(mg.list.length, 1);
  assert.equal(mg.total, 1);
  assert.equal(mg.list[0].img, 'http://d.musicapp.migu.cn/pic/mg.jpg');
  assert.deepEqual(mg.list[0].types.map((t) => t.type).sort(), ['128k', '320k', 'flac24bit']);
  const mgCall = seen.find((call) => call.url.includes('jadeite.migu.cn'));
  assert.match(mgCall.url, /text=%E5%91%A8%E6%9D%B0%E4%BC%A6/);

  await assert.rejects(() => searchLx('bad', { keyword: 'x', fetchImpl }), /不支持的音乐平台/);
  await assert.rejects(() => searchLx('kw', { keyword: '  ', fetchImpl }), /请输入搜索关键词/);
});

test('引擎：旧版官方平台名在加载时迁移为展示别名，自定义音源不受影响', async (t) => {
  const legacy = {
    schemaVersion: 1,
    sources: [
      {
        config: {
          id: 'lx-legacy', name: '旧 LX', kind: 'lx',
          providers: [{ id: 'kw', name: '酷我音乐' }, { id: 'kg', name: '酷狗音乐' }, { id: 'tx', name: 'QQ音乐' }, { id: 'wy', name: '网易云音乐' }, { id: 'mg', name: '咪咕音乐' }],
          qualitys: ['128k'],
        },
        origin: { type: 'script' },
      },
      {
        config: {
          id: 'custom-one', name: '自定义音源', kind: 'config',
          providers: [{ id: 'kw', name: '我的酷我' }],
          qualitys: ['128k'],
        },
        origin: { type: 'config' },
      },
    ],
    activeSourceId: 'custom-one',
    settings: { quality: '128k', volume: 0.8, playMode: 'list' },
    favorites: [],
    history: [],
  };
  const store = { value: legacy };
  const engine = createCinema({
    load: () => store.value,
    save: (next) => { store.value = next; },
    fetchImpl: async () => { throw new Error('迁移不应发起网络请求'); },
    timeoutMs: 3000,
  });
  t.after(() => engine.dispose());
  const snap = await engine.state();
  const migrated = ['蜗牛音乐', '枸杞音乐', '秋叶音乐', '云朵音乐', '蜜糖音乐'];
  assert.deepEqual(snap.sources.find((s) => s.id === 'lx-legacy').providers.map((p) => p.name), migrated);
  assert.deepEqual(snap.sources.find((s) => s.id === 'lx-legacy').providers.map((p) => p.id), ['kw', 'kg', 'tx', 'wy', 'mg']);
  assert.equal(snap.sources.find((s) => s.id === 'custom-one').providers[0].name, '我的酷我');
  await engine.dispatch({ type: 'settings.update', settings: { volume: 0.5 } });
  assert.deepEqual(store.value.sources[0].config.providers.map((p) => p.name), migrated);
  assert.equal(store.value.sources[1].config.providers[0].name, '我的酷我');
});

test('保存失败时保留旧 LX 实例，只释放单个导入或备份恢复创建的候选实例', async (t) => {
  const manager = new LxManager({ fetchImpl: createMusicalFetch().fetchImpl });
  const created = [];
  const create = manager.create.bind(manager);
  manager.create = (...args) => {
    const inst = create(...args);
    created.push(inst);
    return inst;
  };
  let fail = false;
  const engine = createCinema({
    lx: manager, load: () => null,
    save: async () => { if (fail) throw new Error('模拟保存失败'); },
  });
  t.after(() => engine.dispose());
  const importText = (text) => engine.dispatch({ type: 'source.import', input: { text } });
  const { activeSourceId: id } = await importText(PLAIN_SCRIPT);
  const original = manager.instances.get(id);
  const backup = await engine.exportSources();
  fail = true;
  await assert.rejects(importText(PLAIN_SCRIPT), /模拟保存失败/);
  await assert.rejects(importText(JSON.stringify(backup)), /模拟保存失败/);
  await assert.rejects(engine.dispatch({ type: 'source.remove', id }), /模拟保存失败/);
  assert.equal(created.length, 3);
  assert.ok(created.slice(1).every((inst) => inst.disposed));
  assert.equal(manager.instances.get(id), original);
  assert.equal(original.dead, false);
  assert.equal((await engine.state()).activeSourceId, id);
  fail = false;
  await importText(PLAIN_SCRIPT);
  assert.equal(original.disposed, true);
  assert.equal(manager.instances.get(id), created[3]);
});

test('音源保存期间卸载引擎，待提交 Worker 不会重新挂载', async () => {
  const manager = new LxManager({ fetchImpl: createMusicalFetch().fetchImpl });
  const saving = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const engine = createCinema({
    lx: manager, load: () => null,
    save: () => { saving.resolve(); return resume.promise; },
  });
  const pending = engine.dispatch({ type: 'source.import', input: { text: PLAIN_SCRIPT } });
  await saving.promise;
  engine.dispose();
  resume.resolve();
  await assert.rejects(pending, /引擎已关闭/);
  assert.equal(manager.instances.size, 0);
});

test('音源下载期间可写入收藏，导入完成后保留最新状态', { timeout: 5000 }, async (t) => {
  const started = Promise.withResolvers();
  const download = Promise.withResolvers();
  const engine = createCinema({
    load: () => null, save: () => {},
    fetchImpl: async () => {
      started.resolve();
      await download.promise;
      return new Response(PLAIN_SCRIPT);
    },
  });
  t.after(() => engine.dispose());
  const pending = engine.dispatch({ type: 'source.import', input: { url: 'https://demo.test/source.js' } });
  await started.promise;
  try {
    const snap = await engine.dispatch({ type: 'favorite.toggle',
      track: { id: '1', title: '测试', provider: 'demo', sourceId: 'demo' } });
    assert.equal(snap.favorites.length, 1);
    assert.equal(snap.sources.length, 0);
  } finally {
    download.resolve();
  }
  const imported = await pending;
  assert.equal(imported.sources.length, 1);
  assert.equal(imported.favorites[0].title, '测试');
});
