import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, parseLrc } from '../src/player.mjs';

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

test('播放器：音源导入、切换、移除与队列管理', async () => {
  const { rpc, snapshot } = makeRpc();
  const audio = fakeAudio();
  const player = createPlayer({ rpc, audio });
  await player.init();

  const ok = await player.importSource({ text: '{}' });
  assert.equal(ok, true);
  assert.equal(player.state.view, 'sources');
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

test('播放器：没有任何音源时进入音源页，搜索给出明确提示', async () => {
  const { rpc, snapshot, calls } = makeRpc();
  snapshot.sources = [];
  snapshot.activeSourceId = null;
  const player = createPlayer({ rpc, audio: fakeAudio() });
  await player.init();
  assert.equal(player.state.view, 'sources');
  assert.equal(player.state.provider, '');
  player.setKeyword('周杰伦');
  await player.search();
  assert.match(player.state.searchError, /还没有可用的音源/);
  assert.equal(player.state.searching, false);
  assert.equal(player.state.result.length, 0);
  assert.equal(calls.some((call) => Array.isArray(call) && call[0] === 'search'), false, '没有音源时不发起搜索');
});
