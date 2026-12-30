import assert from 'node:assert/strict';
import { cp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { PACKAGE_ID, INVOCATIONS, STREAM_PREFIX, FILM_PLAY_PREFIX } from '../src/protocol.mjs';

// 用已安装的真实 Cordis / Typert Gateway / 存储域加载插件源码，仅替换网络出口。不触碰真实用户数据。
const runtime = process.env.DSH_RUNTIME || 'D:/harness/resources/app/dsh';
const runtimeManifest = JSON.parse(await readFile(join(runtime, 'package.json'), 'utf8'));
assert.ok(['@deepseek-ai/dsh', '@deepseek-ai/dsh-desktop-runtime'].includes(runtimeManifest.name), 'DSH_RUNTIME 必须指向 Harness CLI 或桌面运行时包');
const requireRuntime = createRequire(resolve(runtime, 'package.json'));
// 桌面 profile 可保留旧版 peer 依赖；测试时让宿主和插件分别按实际路径解析。
const requirePeers = process.env.DSH_PROFILE_DEPS
  ? createRequire(resolve(process.env.DSH_PROFILE_DEPS, 'package.json'))
  : requireRuntime;
const loadRuntime = (name) => import(pathToFileURL(requireRuntime.resolve(name)).href);
const [{ Context }, registry, gateway, storage, jsonStorage, domains] = await Promise.all([
  loadRuntime('@deepseek-ai/cordis'),
  loadRuntime('@deepseek-ai/dsh-typert-registry'),
  loadRuntime('@deepseek-ai/dsh-api-gateway'),
  loadRuntime('@deepseek-ai/dsh-storage'),
  loadRuntime('@deepseek-ai/dsh-storage-json'),
  loadRuntime('@deepseek-ai/dsh-storage-domain'),
]);

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = join(projectRoot, '.test-results', `host-smoke-${randomUUID()}`);
await mkdir(outputDirectory, { recursive: true });

const fixture = join(outputDirectory, 'plugin');
const manifest = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8'));
await mkdir(fixture, { recursive: true });
await cp(join(projectRoot, 'src'), join(fixture, 'src'), { recursive: true });
await writeFile(join(fixture, 'package.json'), JSON.stringify(manifest, null, 2));
for (const dependency of Object.keys(manifest.peerDependencies)) {
  const target = dirname(requirePeers.resolve(`${dependency}/package.json`));
  const destination = join(fixture, 'node_modules', dependency);
  await mkdir(dirname(destination), { recursive: true });
  await symlink(target, destination, process.platform === 'win32' ? 'junction' : 'dir');
}
const plugin = await import(pathToFileURL(join(fixture, 'src', 'host.mjs')).href);

// 网络桩：一个两首结果的搜索接口 + 一个会返回 206 的音频地址。
const json = (value, init = {}) => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  if (url.hostname === 'api.demo.test') {
    if (url.pathname === '/search') {
      const keyword = url.searchParams.get('q');
      return json({ code: 0, data: { list: [
        { id: 's1', name: `夜曲 ${keyword}`, artists: [{ name: '周杰伦' }], album: '十一月的萧邦', duration: 226, cover: '/img/1.jpg' },
        { id: 's2', name: '晴天', artists: [{ name: '周杰伦' }], album: '叶惠美', duration: 269, cover: 'https://cdn.demo.test/2.jpg' },
      ] } });
    }
    if (url.pathname === '/song/url') return json({ code: 0, data: { url: 'https://cdn.demo.test/song/s1.flac', br: 320000 } });
    if (url.pathname === '/song/lyric') return json({ code: 0, data: { lrc: { lyric: '[00:01.00]Hello\n[00:02.50]World' } } });
    if (url.pathname.startsWith('/api.php/provide/vod')) {
      return json({ code: 1, page: 1, pagecount: 1, total: 1, list: [{
        vod_id: 101, vod_name: '演示影片', vod_pic: '', vod_year: '2024', type_name: '剧情',
        vod_remarks: 'HD', vod_content: '一部用于冒烟测试的影片',
        vod_play_from: 'm3u8线路', vod_play_url: '第1集$https://cdn.demo.test/hls/demo/index.m3u8',
      }] });
    }
    return json({ code: 1 }, { status: 404 });
  }
  if (url.hostname === 'cdn.demo.test') {
    if (url.pathname.startsWith('/hls/demo/')) {
      if (url.pathname.endsWith('.m3u8')) return new Response('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\nseg-1.ts\n#EXT-X-ENDLIST\n', { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
      return new Response(new Uint8Array(8).fill(3), { status: 200, headers: { 'content-type': 'video/mp2t' } });
    }
    const body = new Uint8Array(1024).fill(7);
    return new Response(body.subarray(0, 512), { status: 206, headers: { 'content-type': 'audio/flac', 'content-range': 'bytes 0-511/1024', 'content-length': '512' } });
  }
  if (url.hostname === 'search.kuwo.cn') {
    return json({ TOTAL: '2', SHOW: '1', abslist: [
      { MUSICRID: 'MUSIC_111', SONGNAME: '晴天', ARTIST: '周杰伦', ALBUM: '叶惠美', ALBUMID: 'al1', DURATION: '269', N_MINFO: 'level:standard,bitrate:128,format:mp3,size:4.20MB;level:hq,bitrate:320,format:mp3,size:9.60MB;level:sq,bitrate:2000,format:flac,size:30.2MB' },
      { MUSICRID: 'MUSIC_222', SONGNAME: '无伴奏信息', ARTIST: '某人', ALBUM: '', ALBUMID: '', DURATION: '0', N_MINFO: '' },
    ] });
  }
  if (url.hostname === 'lx.test') return json({ code: 0, url: 'https://cdn.demo.test/song/lx.mp3' });
  return new Response('not mocked', { status: 502 });
};

const configText = JSON.stringify({
  format: 'audiocinema-source', version: 1, id: 'demo', name: '演示音源', author: 'smoke',
  providers: [{ id: 'demo', name: '演示平台' }], qualitys: ['128k', '320k', 'flac'],
  search: { url: 'https://api.demo.test/search?q={{keyword}}&page={{page}}', list: 'data.list', map: { id: 'id', title: 'name', artist: 'artists.0.name', album: 'album', cover: 'cover', duration: 'duration' } },
  url: { url: 'https://api.demo.test/song/url?id={{track.id}}&br={{br}}', result: 'data.url' },
  lyric: { url: 'https://api.demo.test/song/lyric?id={{track.id}}', result: 'data.lrc.lyric' },
});

// 落雪音乐自定义源：在 Worker 中 inited 声明 kw 平台，musicUrl 通过 lx.request 向测试桩换地址。
const lxScript = `
/**
 * @name 冒烟用落雪源
 * @version 1.0.0
 * @author smoke
 * @description 仅用于宿主冒烟测试
 */
const { EVENT_NAMES, request, on, send } = globalThis.lx
on(EVENT_NAMES.request, ({ source, action, info }) => new Promise((resolve, reject) => {
  request('https://lx.test/url?source=' + source + '&id=' + encodeURIComponent(info.musicInfo.songmid) + '&type=' + info.type, { method: 'get' }, (err, resp) => {
    if (err) return reject(err)
    if (!resp.body || resp.body.code !== 0) return reject(new Error('get url failed'))
    resolve(resp.body.url)
  })
}))
send(EVENT_NAMES.inited, { status: true, openDevTools: false, sources: { kw: { name: 'kw', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k', 'flac'] } } })
`;

const root = new Context();
let pluginFiber;
let ownerPeer;
try {
  await root.plugin(storage.default);
  await root.plugin(jsonStorage, { root: outputDirectory });
  await root.plugin(domains, { backend: 'json' });
  await root.plugin(registry.default);
  if (gateway.default.inject?.includes('remoteAccess')) {
    const [access, connection] = await Promise.all([
      loadRuntime('@deepseek-ai/dsh-api-remote-access'),
      loadRuntime('@deepseek-ai/dsh-client-connection'),
    ]);
    await root.plugin(access.default);
    ownerPeer = new connection.Peer(root, { principal: { kind: 'owner' } });
  }
  await root.plugin(gateway.default);
  pluginFiber = await root.plugin(plugin, { requestTimeoutMs: 5000, streamTtlHours: 6 });
  const typert = root.get('typert');
  const dispatcher = root.get('typertGateway');
  assert.ok(dispatcher, 'Typert Gateway 必须就绪');
  const invoke = (method, args = {}) => dispatcher.invoke({ namespace: 'cinema', method, args, ...(ownerPeer ? { peer: ownerPeer } : {}) });
  const service = root.get('cinema');
  assert.ok(service, 'Host 插件必须注册 cinema 服务');
  assert.equal(typert.getPackage(PACKAGE_ID, 'host').package, PACKAGE_ID);
  for (const descriptor of INVOCATIONS) assert.equal(typert.local.get(`${descriptor.namespace}/${descriptor.method}`).id, descriptor.id);

  const initial = await invoke('state');
  assert.equal(initial.schemaVersion, 1);
  assert.equal(initial.sources.length, 0);
  assert.equal(initial.activeSourceId, null);

  await assert.rejects(invoke('action', { input: { type: 'nope' } }), (error) => error.code === 'gateway/input-invalid');
  await assert.rejects(invoke('search', { input: { keyword: '' } }), (error) => error.code === 'gateway/input-invalid');

  const imported = await invoke('action', { input: { type: 'source.import', input: { text: configText } } });
  assert.equal(imported.sources.length, 1);
  const sourceId = imported.activeSourceId;
  assert.ok(imported.sources.some((item) => item.id === sourceId && item.name === '演示音源' && item.builtin === undefined));

  const found = await invoke('search', { input: { keyword: '周杰伦', page: 1, limit: 30 } });
  assert.equal(found.tracks.length, 2);
  assert.equal(found.tracks[0].title, '夜曲 周杰伦');
  assert.equal(found.tracks[0].artist, '周杰伦');
  assert.equal(found.tracks[0].cover, 'https://api.demo.test/img/1.jpg');
  assert.equal(found.provider, 'demo');

  const resolved = await invoke('resolve', { input: { track: found.tracks[0] } });
  assert.ok(resolved.url.startsWith(STREAM_PREFIX));
  const ticket = resolved.url.slice(STREAM_PREFIX.length);
  assert.equal(resolved.quality, '128k');

  const media = await service.engine.proxy(ticket, { range: 'bytes=0-511' });
  assert.equal(media.status, 206);
  assert.equal(new Headers(media.headers).get('content-range'), 'bytes 0-511/1024');
  assert.equal(media.body instanceof ReadableStream, true);

  const lyric = await invoke('lyric', { input: { track: found.tracks[0] } });
  assert.match(lyric.lyric, /Hello/);

  // ── 落雪自定义源：经由 Typert 导入脚本 → 内置酷我搜索 → 脚本换地址 → 票据代理 ──
  const lxImported = await invoke('action', { input: { type: 'source.import', input: { text: lxScript } } });
  assert.equal(lxImported.sources.length, 2);
  const lxSource = lxImported.sources.find((item) => item.id === lxImported.activeSourceId);
  assert.equal(lxSource.kind, 'lx');
  assert.equal(lxSource.name, '冒烟用落雪源');
  assert.deepEqual(lxSource.providers.map((p) => p.id), ['kw']);
  assert.deepEqual(lxSource.qualitys, ['128k', '320k', 'flac']);
  const lxFound = await invoke('search', { input: { keyword: '周杰伦', page: 1, limit: 10, provider: 'kw' } });
  assert.equal(lxFound.tracks.length, 1);
  assert.equal(lxFound.tracks[0].title, '晴天');
  assert.equal(lxFound.tracks[0].artist, '周杰伦');
  const lxResolved = await invoke('resolve', { input: { track: lxFound.tracks[0], quality: '320k' } });
  assert.ok(lxResolved.url.startsWith(STREAM_PREFIX));
  assert.equal(lxResolved.quality, '320k');
  const lxMedia = await service.engine.proxy(lxResolved.url.slice(STREAM_PREFIX.length), { range: 'bytes=0-511' });
  assert.equal(lxMedia.status, 206);

  // ── 影视模块：独立存储域、站点导入、搜索、详情、HLS 取流与分片重写 ──
  const filmInitial = await invoke('filmState');
  assert.equal(filmInitial.schemaVersion, 1);
  assert.equal(filmInitial.sources.length, 0);
  await assert.rejects(invoke('filmAction', { input: { type: 'nope' } }), (error) => error.code === 'gateway/input-invalid');
  const filmImported = await invoke('filmAction', { input: { type: 'source.import', input: { text: JSON.stringify({ site: [{ name: '演示影视', api: 'https://api.demo.test/api.php/provide/vod/', search: true }] }) } } });
  assert.equal(filmImported.state.sources.length, 1);
  const filmSiteId = filmImported.state.sources[0].id;
  assert.equal(filmImported.state.sources[0].supported, true);
  const filmFound = await invoke('filmSearch', { input: { keyword: '演示', scope: 'site', page: 1 } });
  assert.equal(filmFound.groups.length, 1);
  assert.equal(filmFound.groups[0].ok, true);
  assert.equal(filmFound.groups[0].items[0].name, '演示影片');
  const filmDetail = await invoke('filmDetail', { input: { siteId: filmSiteId, videoId: '101' } });
  assert.equal(filmDetail.lines[0].episodes[0].name, '第1集');
  const filmPlay = await invoke('filmPlay', { input: { siteId: filmSiteId, videoId: '101', lineIndex: 0, episodeIndex: 0 } });
  assert.ok(filmPlay.url.startsWith(FILM_PLAY_PREFIX));
  assert.equal(filmPlay.kind, 'hls');
  const playlist = await service.film.serve(new URL(filmPlay.url, 'http://localhost').pathname);
  assert.equal(playlist.status, 200);
  const partUrl = /\/audio-cinema\/film\/part\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+/.exec(playlist.body)?.[0];
  assert.ok(partUrl, 'HLS 媒体列表被改写为同源代理地址');
  const segment = await service.film.serve(partUrl);
  assert.equal(segment.status, 200);
  await invoke('filmAction', { input: { type: 'history.add', item: { siteId: filmSiteId, videoId: '101', title: '演示影片', lineIndex: 0, episodeIndex: 0, progress: 12, duration: 60 } } });
  await invoke('filmAction', { input: { type: 'favorite.toggle', item: { siteId: filmSiteId, videoId: '101', title: '演示影片' } } });

  await invoke('action', { input: { type: 'favorite.toggle', track: found.tracks[0] } });
  await invoke('action', { input: { type: 'history.add', track: found.tracks[1] } });
  const after = await invoke('action', { input: { type: 'settings.update', settings: { quality: '320k', volume: 0.5 } } });
  assert.equal(after.settings.quality, '320k');
  assert.equal(after.favorites.length, 1);
  assert.equal(after.history.length, 1);

  // 卸载后持久化数据保留，重新加载仍可读回。
  await pluginFiber.dispose();
  pluginFiber = undefined;
  assert.equal(root.get('cinema'), undefined);
  pluginFiber = await root.plugin(plugin, { requestTimeoutMs: 5000, streamTtlHours: 6 });
  const restored = await root.get('typertGateway').invoke({ namespace: 'cinema', method: 'state', args: {}, ...(ownerPeer ? { peer: ownerPeer } : {}) });
  assert.equal(restored.sources.length, 2);
  assert.ok(restored.sources.some((item) => item.kind === 'lx' && item.name === '冒烟用落雪源'));
  assert.equal(restored.favorites.length, 1);
  assert.equal(restored.settings.quality, '320k');
  const filmRestored = await root.get('typertGateway').invoke({ namespace: 'cinema', method: 'filmState', args: {}, ...(ownerPeer ? { peer: ownerPeer } : {}) });
  assert.equal(filmRestored.sources.length, 1);
  assert.equal(filmRestored.history.length, 1);
  assert.equal(filmRestored.favorites.length, 1);

  console.log(JSON.stringify({
    ok: true, runtime: runtimeManifest.version,
    checks: ['Cordis plugin loading', 'Typert RPC validation and dispatch', 'source import', 'search mapping', 'token resolve', 'range proxy', 'lyric', 'LX script import in worker', 'LX script search/resolve/proxy', 'film source import', 'film search/detail', 'film HLS proxy rewrite', 'settings/favorites/history persistence across reload (music + film)'],
    storage: outputDirectory,
  }, null, 2));
} finally {
  await pluginFiber?.dispose();
  await ownerPeer?.dispose();
  await root.fiber.dispose();
}
