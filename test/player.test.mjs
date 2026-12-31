import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, parseLrc, shouldBufferAudioSource } from '../src/player.mjs';

const STREAM = `/audio-cinema/stream/${'a'.repeat(32)}`;

function fakeAudio() {
  const listeners = new Map();
  return {
    volume: 0.8, muted: false, src: '', currentTime: 0, duration: 0, paused: true,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type) { for (const fn of listeners.get(type) ?? []) fn(); },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    removeAttribute() { this.src = ''; },
    load() {},
  };
}

const trackA = { id: 't1', title: '夜曲', artist: '周杰伦', album: '十一月的萧邦', duration: 226, provider: 'demo', sourceId: 'demo', cover: '', raw: {} };
const trackB = { id: 't2', title: '晴天', artist: '周杰伦', album: '叶惠美', duration: 269, provider: 'demo', sourceId: 'demo', cover: '', raw: {} };

function makeRpc() {
  const snapshot = {
    schemaVersion: 1,
    sources: [
      { id: 'demo', name: '演示音源', description: '', author: '', homepage: '', builtin: '', providers: [{ id: 'demo', name: '演示平台' }], qualitys: ['128k', '320k'], origin: { type: 'text' }, importedAt: 1 },
    ],
    activeSourceId: 'demo',
    settings: { quality: '128k', volume: 0.8, playMode: 'list' },
    favorites: [],
    history: [],
  };
  const calls = [];
  return {
    calls,
    snapshot,
    rpc: {
      state: async () => structuredClone(snapshot),
      action: async (action) => {
        calls.push(action);
        if (action.type === 'favorite.toggle') {
          const index = snapshot.favorites.findIndex((item) => item.id === action.track.id);
          if (index >= 0) snapshot.favorites.splice(index, 1); else snapshot.favorites.unshift(action.track);
        } else if (action.type === 'history.add') {
          snapshot.history = [action.track, ...snapshot.history.filter((item) => item.id !== action.track.id)].slice(0, 200);
        } else if (action.type === 'track.cover') {
          const fill = (item) => (item.id === action.track.id && item.provider === action.track.provider && !item.cover ? { ...item, cover: action.track.cover } : item);
          snapshot.history = snapshot.history.map(fill);
          snapshot.favorites = snapshot.favorites.map(fill);
        } else if (action.type === 'history.clear') snapshot.history = [];
        else if (action.type === 'settings.update') snapshot.settings = { ...snapshot.settings, ...action.settings };
        else if (action.type === 'source.setActive') snapshot.activeSourceId = action.id;
        else if (action.type === 'source.remove') {
          snapshot.sources = snapshot.sources.filter((item) => item.id !== action.id);
          if (snapshot.activeSourceId === action.id) snapshot.activeSourceId = snapshot.sources[0]?.id ?? null;
        } else if (action.type === 'source.import') {
          snapshot.sources.push({ id: 'imported', name: '导入的音源', description: '', author: '', homepage: '', builtin: '', providers: [{ id: 'demo', name: '演示平台' }], qualitys: ['128k'], origin: { type: 'text' }, importedAt: 2 });
          snapshot.activeSourceId = 'imported';
        }
        return structuredClone(snapshot);
      },
      search: async (input) => {
        calls.push(['search', input]);
        return { tracks: structuredClone(input.page === 1 ? [trackA, trackB] : [trackB]), page: input.page, hasMore: input.page === 1, keyword: input.keyword, sourceId: snapshot.activeSourceId, provider: input.provider ?? 'demo' };
      },
      resolve: async (input) => { calls.push(['resolve', input]); return { url: STREAM, quality: '128k', proxied: true }; },
      lyric: async (input) => { calls.push(['lyric', input]); return { lyric: '[00:01.00]Hello\n[00:02.50]World' }; },
    },
  };
}

async function settle() { for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); }

test('parseLrc：多时间戳、offset、元数据与纯文本', () => {
  const lines = parseLrc('[ti:夜曲]\n[offset:500]\n[00:10.00][01:20.50]副歌\n[00:05.2]前奏\n无时间戳');
  assert.deepEqual(lines.map((line) => [line.time, line.text]), [[4.7, '前奏'], [9.5, '副歌'], [80, '副歌']]);
  assert.deepEqual(parseLrc(''), []);
  assert.deepEqual(parseLrc('只有一行歌词\n第二行'), [{ time: -1, text: '只有一行歌词' }, { time: -1, text: '第二行' }]);
});

test('播放器：只有非 HTTP(S) 页面协议需要整段缓存音频', () => {
  assert.equal(shouldBufferAudioSource('http:'), false);
  assert.equal(shouldBufferAudioSource('https:'), false);
  assert.equal(shouldBufferAudioSource('dsh-app:'), true);
  assert.equal(shouldBufferAudioSource(''), false);
});

test('播放器：初始化、搜索、追加分页与状态同步', async () => {
  const { rpc, calls } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  assert.equal(player.audio, audio);
  const stop = player.bind();
  await player.init();
  assert.equal(player.state.ready, true);
  assert.equal(player.state.provider, 'demo');
  assert.equal(audio.volume, 0.8);

  await player.search();
  assert.equal(calls.filter((call) => Array.isArray(call)).length, 0);

  player.setKeyword('周杰伦');
  await player.search();
  assert.equal(player.state.result.length, 2);
  assert.equal(player.state.resultHasMore, true);
  const firstSearch = calls.find((call) => Array.isArray(call) && call[0] === 'search');
  assert.deepEqual(firstSearch[1], { keyword: '周杰伦', page: 1, limit: 30, provider: 'demo' });

  await player.search({ append: true });
  assert.equal(player.state.result.length, 2, '追加时去重');
  assert.equal(player.state.resultPage, 2);
  assert.equal(player.state.resultHasMore, false);
  stop();
});

test('播放器：新搜索立即清空旧结果，失败后不再残留上一次列表', async () => {
  const { rpc } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  const stop = player.bind();
  await player.init();
  player.setKeyword('青丝');
  await player.search();
  assert.equal(player.state.result.length, 2);
  assert.equal(player.state.resultHasMore, true);
  assert.equal(player.state.resultKeyword, '青丝');

  let failSearch;
  rpc.search = () => new Promise((_, reject) => {
    failSearch = () => reject(new Error('无法连接上游服务：ECONNRESET'));
  });
  const pending = player.search();
  assert.equal(player.state.searching, true);
  assert.equal(player.state.result.length, 0, '发起新搜索时立刻清空旧列表');
  assert.equal(player.state.resultHasMore, false);
  assert.equal(player.state.resultPage, 0);
  assert.equal(player.state.resultKeyword, '青丝');

  failSearch();
  await pending;
  assert.equal(player.state.searching, false);
  assert.equal(player.state.result.length, 0, '搜索失败后不保留旧关键词数据');
  assert.equal(player.state.resultKeyword, '青丝');
  assert.match(player.state.searchError, /无法连接上游服务：ECONNRESET/);
  stop();
});

test('播放器：输入即自动搜索，防抖、输入法组合与并发覆盖', async () => {
  const { rpc, calls } = makeRpc();
  const pending = [];
  rpc.search = (input) => {
    calls.push(['search', input]);
    return new Promise((resolve) => pending.push({ input, resolve }));
  };
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  const stop = player.bind();
  await player.init();

  player.setKeyword('周');
  await new Promise((resolve) => setTimeout(resolve, 60));
  player.setKeyword('周杰', { autoSearch: false });
  await new Promise((resolve) => setTimeout(resolve, 360));
  assert.equal(pending.length, 0, '输入法组合期间和组合取消后不自动发请求');

  player.setKeyword('周杰伦');
  await new Promise((resolve) => setTimeout(resolve, 360));
  assert.equal(pending.length, 1, '停止输入后自动搜索一次');
  assert.equal(pending[0].input.keyword, '周杰伦');

  player.setKeyword('周杰伦 夜曲');
  await new Promise((resolve) => setTimeout(resolve, 360));
  assert.equal(pending.length, 2, '前一次请求未返回时仍可发起新关键词搜索');
  assert.equal(pending[1].input.keyword, '周杰伦 夜曲');

  pending[1].resolve({ tracks: [trackA], page: 1, hasMore: false, keyword: '周杰伦 夜曲', sourceId: 'demo', provider: 'demo' });
  await settle();
  assert.equal(player.state.resultKeyword, '周杰伦 夜曲');
  assert.deepEqual(player.state.result.map((item) => item.id), ['t1']);

  pending[0].resolve({ tracks: [trackB], page: 1, hasMore: true, keyword: '周杰伦', sourceId: 'demo', provider: 'demo' });
  await settle();
  assert.equal(player.state.resultKeyword, '周杰伦 夜曲', '旧请求晚到不会覆盖新结果');
  assert.deepEqual(player.state.result.map((item) => item.id), ['t1']);

  player.setKeyword('');
  assert.equal(player.state.resultKeyword, '');
  assert.equal(player.state.result.length, 0);
  assert.equal(player.state.searching, false);
  stop();
});

test('播放器：播放队列、音频事件、歌词同步、切歌与收藏', async () => {
  const { rpc, calls, snapshot } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  const stop = player.bind();
  await player.init();
  player.setKeyword('周杰伦');
  await player.search();
  player.playList(player.state.result, 0);
  await settle();
  assert.equal(audio.src, STREAM);
  assert.equal(player.state.queueIndex, 0);
  audio.emit('playing');
  assert.equal(player.state.status, 'playing');
  assert.equal(snapshot.history[0].id, 't1');
  assert.equal(player.state.lyrics.lines.length, 2);

  audio.duration = 226;
  audio.currentTime = 81;
  audio.emit('timeupdate');
  assert.equal(player.state.position, 81);
  assert.equal(player.state.duration, 226);
  assert.equal(player.state.lyrics.current, 1, '81s 落在第二句');

  player.seek(1);
  assert.equal(audio.currentTime, 1);
  audio.currentTime = 1;
  audio.emit('timeupdate');
  assert.equal(player.state.lyrics.current, 0);

  player.next();
  await settle();
  assert.equal(player.state.queueIndex, 1);
  assert.equal(player.currentTrack().id, 't2');
  assert.equal(snapshot.history[0].id, 't2');

  audio.emit('ended');
  await settle();
  assert.equal(player.state.queueIndex, 0, '列表模式播完回到第一首');

  await player.toggleFavorite(trackA);
  assert.equal(snapshot.favorites.length, 1);
  assert.equal(player.isFavorite(trackA), true);
  await player.toggleFavorite(trackA);
  assert.equal(player.isFavorite(trackA), false);

  player.setVolume(0.35);
  assert.equal(audio.volume, 0.35);
  player.toggleMute();
  assert.equal(audio.muted, true);
  player.cycleMode();
  assert.equal(player.state.mode, 'single');
  assert.equal(snapshot.settings.playMode, 'single');
  stop();
});

test('播放器：从歌词页操作队列时切歌保留歌词页，移除最后一首后退出歌词页', async () => {
  const { rpc } = makeRpc();
  const player = createPlayer({ rpc, audio: fakeAudio() });
  await player.init();
  player.playList([trackA, trackB]);
  await settle();
  player.toggleLyrics(true);
  player.toggleQueue(true);
  player.removeFromQueue(0);
  await settle();
  assert.equal(player.currentTrack().id, trackB.id);
  assert.equal(player.state.lyricsOpen, true);
  player.removeFromQueue(0);
  assert.equal(player.state.lyricsOpen, false);
  assert.equal(player.state.queueOpen, true);
});

test('播放器：悬浮歌词是独立开关，不打开歌词详情页；没有歌曲时不打开，清空队列后自动关闭', async () => {
  const { rpc } = makeRpc();
  const player = createPlayer({ rpc, audio: fakeAudio() });
  await player.init();
  player.toggleFloatLyrics(true);
  assert.equal(player.state.floatLyrics, false, '没有歌曲时不打开悬浮歌词');
  player.playList([trackA, trackB]);
  await settle();
  player.toggleFloatLyrics();
  assert.equal(player.state.floatLyrics, true);
  assert.equal(player.state.lyricsOpen, false, '“词”只开悬浮歌词，不进入歌词详情页');
  player.toggleLyrics(true);
  assert.equal(player.state.floatLyrics, true, '歌词详情页与悬浮歌词互不影响');
  assert.equal(player.state.lyricsOpen, true);
  player.removeFromQueue(0);
  await settle();
  assert.equal(player.currentTrack().id, trackB.id);
  assert.equal(player.state.floatLyrics, true, '切歌后悬浮歌词保持开启');
  player.removeFromQueue(0);
  assert.equal(player.state.floatLyrics, false, '清空队列后自动关闭悬浮歌词');
  assert.equal(player.state.lyricsOpen, false);
});

test('播放器：歌词响应补出的封面回填当前歌曲、历史、收藏并持久化', async () => {
  const { rpc, snapshot } = makeRpc();
  rpc.lyric = async () => ({ lyric: '[00:01.00]Hello', cover: 'https://img.test/t1.jpg' });
  const audio = fakeAudio();
  const stored = new Map();
  const storage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const player = createPlayer({ rpc, audio, storage });
  const stop = player.bind();
  await player.init();
  await player.toggleFavorite(trackA);
  player.setKeyword('周杰伦');
  await player.search();
  player.playList(player.state.result, 0);
  await settle();
  await settle();

  assert.equal(player.currentTrack().cover, 'https://img.test/t1.jpg');
  assert.equal(snapshot.history[0].cover, 'https://img.test/t1.jpg');
  assert.equal(snapshot.favorites[0].cover, 'https://img.test/t1.jpg');
  const saved = JSON.parse(stored.get('audiocinema.player.v1'));
  assert.equal(saved.queue[0].cover, 'https://img.test/t1.jpg');
  stop();
});

test('播放器：音源导入弹层、切换、移除与队列管理', async () => {
  const { rpc, snapshot } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  await player.init();

  player.openImport(true);
  assert.equal(player.state.importOpen, true);
  assert.equal(player.state.view, 'search');
  const ok = await player.importSource({ text: '{}' });
  assert.equal(ok, true);
  assert.equal(player.state.importOpen, false);
  assert.equal(player.state.view, 'search');
  assert.equal(player.state.snapshot.activeSourceId, 'imported');
  assert.equal(player.state.provider, 'demo');
  assert.equal(player.state.toasts.length, 1);

  await player.activateSource('demo');
  assert.equal(snapshot.activeSourceId, 'demo');
  await player.removeSource('imported');
  assert.equal(snapshot.sources.length, 1);

  player.setKeyword('夜曲');
  await player.search();
  player.playList([trackA, trackB], 0);
  await settle();
  player.removeFromQueue(0);
  await settle();
  assert.equal(player.currentTrack().id, 't2');

  await player.clearHistory();
  assert.equal(player.state.snapshot.history.length, 0);
  player.setQuality('320k');
  await settle();
  assert.equal(player.state.snapshot.settings.quality, '320k');
});

test('播放器：没有任何音源时保持搜索页等待内嵌引导，搜索给出明确提示', async () => {
  const { rpc, snapshot, calls } = makeRpc();
  snapshot.sources = [];
  snapshot.activeSourceId = null;
  const player = createPlayer({ rpc, audio: fakeAudio() });
  await player.init();
  assert.equal(player.state.view, 'search');
  assert.equal(player.state.provider, '');
  player.setKeyword('周杰伦');
  await player.search();
  assert.match(player.state.searchError, /还没有可用的音源/);
  assert.equal(player.state.searching, false);
  assert.equal(player.state.result.length, 0);
  assert.equal(calls.some((call) => Array.isArray(call) && call[0] === 'search'), false, '没有音源时不发起搜索');
});

test('缓存加载失败时同曲只刷新一次，同时收到 error 和 play 拒绝也不会跳歌', async t => {
  const { rpc, snapshot } = makeRpc();
  const audio = fakeAudio();
  const requests = [];
  rpc.resolve = async input => {
    requests.push(input);
    return { url: STREAM, provider: 'kg', cached: true };
  };
  audio.play = async () => {
    audio.emit('error');
    throw new Error('media failed');
  };
  const player = createPlayer({ rpc, audio });
  t.after(player.bind());
  await player.init();
  player.state.queue = [trackA, trackB];
  await player.playAt(0);
  await settle();
  assert.deepEqual(requests, [{ track: trackA }, { track: trackA, refresh: true }]);
  assert.equal(player.state.status, 'error');
  assert.equal(player.state.queueIndex, 0);
  assert.equal(player.state.toasts.length, 1);
  assert.equal(snapshot.history.length, 0);
});

test('换源成功后保留原始队列与历史，连续失败只显示最近的播放提示', async t => {
  const { rpc, snapshot } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  t.after(player.bind());
  await player.init();
  player.state.queue = [trackA, trackB];
  rpc.resolve = async () => { throw new Error('蜗牛音乐 HTTP 404'); };
  await player.playAt(0);
  await player.playAt(1);
  assert.equal(player.state.toasts.length, 1);
  assert.match(player.state.toasts[0].text, /晴天.*404/);
  rpc.resolve = async () => ({ url: STREAM, provider: 'kg' });
  await player.playAt(0);
  assert.equal(player.state.playbackProvider, 'kg');
  assert.equal(player.state.toasts.length, 0);
  assert.equal(snapshot.history[0].id, trackA.id);
  assert.equal(player.state.queue[0].provider, 'demo');
});

test('换源等待期间切换到影视或清空队列，旧请求不得重新开始播放', async t => {
  const { rpc } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  t.after(player.bind());
  await player.init();
  player.state.queue = [trackA];
  for (const cancel of [player.pause, () => player.removeFromQueue(0)]) {
    const pending = Promise.withResolvers();
    rpc.resolve = () => pending.promise;
    const job = player.playAt(0);
    cancel();
    pending.resolve({ url: STREAM });
    await job;
    assert.equal(audio.src, '');
    assert.equal(player.state.status, 'idle');
  }
});

test('长队列不受历史和收藏快照影响，重启恢复当前歌曲附近的 300 首', async () => {
  const { rpc } = makeRpc();
  const data = new Map();
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
  const player = createPlayer({ rpc, audio: fakeAudio(), storage, onToast() {} });
  await player.init();
  const tracks = Array.from({ length: 350 }, (_, i) => ({ ...trackA, id: String(i + 1) }));
  player.playList(tracks, 319);
  await settle();
  await player.toggleFavorite(tracks[319]);
  assert.equal(player.state.queue.length, 350);
  assert.equal(player.currentTrack().id, '320');
  const restored = createPlayer({ rpc, audio: fakeAudio(), storage });
  await restored.init();
  assert.equal(restored.state.queue.length, 300);
  assert.equal(restored.currentTrack().id, '320');
  player.next();
  assert.equal(player.currentTrack().id, '321');
});

test('切换、导入或移除当前音源时丢弃尚未返回的旧搜索', async () => {
  for (const operation of ['activate', 'import', 'remove', 'replace']) {
    const { rpc, snapshot } = makeRpc();
    snapshot.sources.push({ ...snapshot.sources[0], id: 'second' });
    const pending = Promise.withResolvers();
    rpc.search = () => pending.promise;
    if (operation === 'replace') rpc.action = async () => structuredClone(snapshot);
    const player = createPlayer({ rpc, audio: fakeAudio(), onToast() {} });
    await player.init();
    player.setKeyword('夜曲', { autoSearch: false });
    const search = player.search();
    if (operation === 'activate') await player.activateSource('second');
    else if (operation === 'remove') await player.removeSource('demo');
    else await player.importSource({ text: '{}' });
    assert.equal(player.state.searching, false);
    pending.resolve({ tracks: [trackA], page: 1, hasMore: true });
    await search;
    assert.deepEqual(player.state.result, [], operation);
    assert.equal(player.state.resultKeyword, '');
    assert.equal(player.state.resultHasMore, false);
  }
});

test('播放进度只通知需要进度的订阅者，普通更新仍通知所有界面', async () => {
  const { rpc } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ audio, rpc });
  await player.init();
  const stop = player.bind();
  let page = 0, bar = 0;
  const off = player.subscribe(() => page++, { progress: false });
  const offBar = player.subscribe(() => bar++);
  audio.duration = 220;
  audio.emit('loadedmetadata');
  audio.currentTime = 1;
  audio.emit('timeupdate');
  assert.deepEqual([page, bar], [0, 2]);
  player.setView('favorites');
  assert.deepEqual([page, bar], [1, 3]);
  off();
  offBar();
  player.setView('history');
  assert.deepEqual([page, bar], [1, 3]);
  stop();
});

test('播放器：桌面自定义协议下缓存为 Blob 后快进与快退保持目标位置', async (t) => {
  const { rpc } = makeRpc();
  const audio = fakeAudio();
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const fetched = [];
  globalThis.window = { location: { protocol: 'dsh-app:' } };
  globalThis.fetch = async (url, options) => {
    fetched.push({ url, options });
    return new Response(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/mpeg' }), {
      status: 200,
      headers: { 'content-type': 'audio/mpeg' },
    });
  };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  });
  const player = createPlayer({ rpc, audio });
  t.after(player.bind());
  await player.init();
  player.state.queue = [trackA, trackB];

  await player.playAt(0);
  assert.equal(fetched.length, 1);
  assert.equal(fetched[0].url, STREAM);
  assert.equal(fetched[0].options.cache, 'no-store');
  assert.ok(fetched[0].options.signal instanceof AbortSignal);
  assert.match(audio.src, /^blob:/, '桌面协议交给音频元素的是可寻址的 Blob URL');

  audio.duration = 226;
  audio.emit('playing');
  player.seek(90);
  assert.equal(audio.currentTime, 90);
  assert.equal(player.state.position, 90);
  player.seek(30);
  assert.equal(audio.currentTime, 30);
  assert.equal(player.state.position, 30);

  const firstBlob = audio.src;
  await player.playAt(1);
  assert.equal(fetched.length, 2);
  assert.notEqual(audio.src, firstBlob, '切歌重新缓存并替换旧 Blob URL');
});

test('播放器：桌面缓存音频期间暂停会取消下载且不开始播放', async (t) => {
  const { rpc } = makeRpc();
  const audio = fakeAudio();
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  let aborted = false;
  globalThis.window = { location: { protocol: 'dsh-app:' } };
  globalThis.fetch = (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => {
      aborted = true;
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    }, { once: true });
  });
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  });
  const player = createPlayer({ rpc, audio });
  t.after(player.bind());
  await player.init();
  player.state.queue = [trackA];

  const job = player.playAt(0);
  await settle();
  assert.equal(aborted, false);
  player.pause();
  await job;
  assert.equal(aborted, true);
  assert.equal(audio.src, '');
  assert.equal(player.state.status, 'idle');
});

test('影视期间禁止音乐切歌或恢复，离开影视后仍可播放', async () => {
  const { rpc } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  await player.init();
  player.playList([trackA, trackB]);
  await settle();
  player.setFilmOpen(true);
  player.next();
  player.togglePlay();
  await settle();
  assert.equal(audio.paused, true);
  assert.equal(player.state.queueIndex, 0);
  player.setFilmOpen(false);
  player.togglePlay();
  await settle();
  assert.equal(audio.paused, false);
});

test('连续调节音量立即生效，销毁时只保存最后一次', async () => {
  const { rpc, calls } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  await player.init();
  for (let i = 1; i <= 30; i++) player.setVolume(i / 100);
  assert.equal(audio.volume, 0.3);
  assert.equal(calls.length, 0);
  player.dispose();
  assert.deepEqual(calls, [{ type: 'settings.update', settings: { volume: 0.3 } }]);
});

test('音乐平台和当前曲目进度跨重启恢复，手动播放后才续播', async () => {
  const { rpc, snapshot } = makeRpc();
  snapshot.sources[0].providers.push({ id: 'other', name: '第二平台' });
  const data = new Map();
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio, storage });
  player.bind();
  await player.init();
  player.setProvider('other');
  player.playList([trackA]);
  await settle();
  audio.currentTime = 46;
  audio.emit('timeupdate');
  player.dispose();
  const next = createPlayer({ rpc, audio: fakeAudio(), storage });
  await next.init();
  assert.equal(next.state.provider, 'other');
  assert.equal(next.audio.paused, true);
  assert.equal(next.state.position, 46);
  next.togglePlay();
  await settle();
  assert.equal(next.audio.currentTime, 46);
  assert.equal(next.audio.paused, false);
});
