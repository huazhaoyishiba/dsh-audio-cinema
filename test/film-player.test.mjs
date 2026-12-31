import test from 'node:test';
import assert from 'node:assert/strict';
import { createFilmPlayer } from '../src/film-player.mjs';

function fakeVideo() {
  const listeners = new Map();
  const video = {
    src: '', currentTime: 0, duration: 0, paused: true, ended: false, volume: 1, muted: false, playbackRate: 1, error: null,
    playCalls: 0, pauseCalls: 0,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type, event = {}) { for (const fn of listeners.get(type) || []) fn(event); },
    play() {
      this.playCalls += 1;
      this.paused = false;
      this.ended = false;
      this.emit('playing');
      return Promise.resolve();
    },
    pause() {
      this.pauseCalls += 1;
      this.paused = true;
      this.emit('pause');
    },
    removeAttribute(name) { if (name === 'src') this.src = ''; },
    load() {},
    canPlayType(type) { return /mpegurl/i.test(type) ? 'maybe' : ''; },
  };
  return video;
}

function fakeHlsClass() {
  class FakeHls {
    static isSupported() { return true; }
    static Events = { ERROR: 'hlsError', MANIFEST_PARSED: 'hlsManifestParsed' };
    static instances = [];
    constructor(options) {
      this.options = options;
      this.handlers = {};
      this.levels = [{ height: 720 }, { height: 1080 }];
      this.currentLevel = -1;
      this.destroyed = false;
      this.url = '';
      this.media = null;
      FakeHls.instances.push(this);
    }
    on(event, fn) { (this.handlers[event] ||= []).push(fn); }
    emit(event, ...args) { for (const fn of this.handlers[event] || []) fn(...args); }
    loadSource(url) { this.url = url; }
    attachMedia(video) { this.media = video; }
    destroy() { this.destroyed = true; }
  }
  return FakeHls;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeHarness({ history = [] } = {}) {
  const snapshot = { history };
  const playCalls = [];
  const pending = [];
  const actions = [];
  const rpc = {
    filmPlay(input) {
      playCalls.push(input);
      const entry = { input, ...deferred() };
      pending.push(entry);
      return entry.promise;
    },
    async filmAction(action) {
      actions.push(action);
      if (action.type === 'history.add') {
        const item = action.item;
        const index = snapshot.history.findIndex((old) => old.siteId === item.siteId && old.videoId === item.videoId);
        if (index >= 0) snapshot.history.splice(index, 1, item);
        else snapshot.history.unshift(item);
      }
      return { state: { ...snapshot, history: [...snapshot.history] } };
    },
  };
  const toasts = [];
  const makePlayer = (video, extra = {}) => createFilmPlayer({
    rpc,
    getSnapshot: () => snapshot,
    onSnapshot: (next) => { snapshot.history = next.history; },
    toast: (message, kind) => toasts.push({ message, kind }),
    isMounted: () => true,
    ...extra,
  });
  const video = fakeVideo();
  const player = makePlayer(video);
  player.attachVideo(video);
  return { snapshot, rpc, playCalls, pending, actions, toasts, player, video, makePlayer };
}

const flush = async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0)); };

const detail = {
  siteId: 'site-a',
  id: 'video-1',
  name: '测试影片',
  siteName: '测试站点',
  lines: [
    { name: '线路A', episodes: [{ name: '第1集' }, { name: '第2集' }] },
    { name: '线路B', episodes: [{ name: '第1集' }] },
  ],
};

test('影视播放：快速连续选集或切线路时只播放最后一次选择', async () => {
  const h = makeHarness();
  assert.equal(h.player.getState().stageOpen, false);

  const first = h.player.playEpisode(0, 0, detail);
  assert.equal(h.player.getState().stageOpen, true);
  assert.equal(h.player.getState().playing.loading, true);
  const second = h.player.playEpisode(0, 1, detail);
  const third = h.player.playEpisode(1, 0, detail);
  assert.equal(h.pending.length, 3);
  assert.deepEqual(h.pending.map((entry) => [entry.input.lineIndex, entry.input.episodeIndex]), [[0, 0], [0, 1], [1, 0]]);

  // 旧请求晚到也不能覆盖最后一次选择；第三个请求最后返回并生效。
  h.pending[0].resolve({ url: '/media/first.mp4', kind: 'mp4' });
  await flush();
  assert.equal(h.video.src, '', '第一个过期请求不应启动视频');
  h.pending[1].resolve({ url: '/media/second.mp4', kind: 'mp4' });
  await flush();
  assert.equal(h.video.src, '', '第二个过期请求不应启动视频');
  assert.equal(h.player.getState().playing.loading, true);
  h.pending[2].resolve({ url: '/media/third.mp4', kind: 'mp4' });
  await Promise.all([first, second, third]);
  await flush();

  const state = h.player.getState().playing;
  assert.equal(h.video.src, '/media/third.mp4');
  assert.equal(state.lineIndex, 1);
  assert.equal(state.episodeIndex, 0);
  assert.equal(state.loading, false);
  assert.equal(h.video.playCalls, 1, '只有最后一次选择会起播');

  // 播放中切线路：记住当前进度，新线路加载后从该位置继续。
  h.video.currentTime = 42;
  h.video.duration = 100;
  h.player.switchLine(0);
  assert.equal(h.pending.length, 4);
  assert.equal(h.pending[3].input.lineIndex, 0);
  h.pending[3].resolve({ url: '/media/line-a.mp4', kind: 'mp4' });
  await flush();
  assert.equal(h.video.src, '/media/line-a.mp4');
  h.video.duration = 100;
  h.video.emit('loadedmetadata');
  assert.equal(h.video.currentTime, 42, '切线路沿用切换前的播放位置');
  assert.ok(h.toasts.some((item) => item.message === '已从 0:42 继续播放'));
});

test('影视播放：关闭播放页后旧请求和 HLS 清单都不会重新起播', async () => {
  const h = makeHarness();
  const request = h.player.playEpisode(0, 0, detail);
  h.player.closeStage();
  assert.equal(h.player.getState().stageOpen, false);
  assert.equal(h.player.getState().playing, null);
  h.pending[0].resolve({ url: '/media/late.mp4', kind: 'mp4' });
  await request;
  await flush();
  assert.equal(h.video.src, '', '关闭播放页后请求才返回，也不能设置视频源');
  assert.equal(h.video.playCalls, 0, '关闭播放页后旧请求不能启动播放');

  const FakeHls = fakeHlsClass();
  const hlsHarness = makeHarness();
  const video = fakeVideo();
  const player = hlsHarness.makePlayer(video, { Hls: FakeHls });
  player.attachVideo(video);
  const hlsRequest = player.playEpisode(0, 0, detail);
  hlsHarness.pending[0].resolve({ url: '/media/master.m3u8', kind: 'hls' });
  await hlsRequest;
  await flush();
  assert.equal(FakeHls.instances.length, 1);
  const instance = FakeHls.instances[0];
  assert.equal(instance.url, '/media/master.m3u8');
  assert.equal(video.playCalls, 0, 'HLS 清单未解析前不播放');
  player.closeStage();
  assert.equal(player.getState().stageOpen, false);
  assert.equal(video.paused, true);
  instance.emit('hlsManifestParsed');
  assert.equal(video.playCalls, 0, '关闭播放页后清单解析完成也不能自动起播');
  player.showStage();
  player.resumePlayback();
  assert.equal(video.playCalls, 1, '重新打开播放页后点击继续才起播');
  player.dispose();
  assert.equal(instance.destroyed, true);
});

test('影视播放：卸载保存进度，重新打开恢复集数与进度，自动连播只触发一次', async () => {
  const h = makeHarness();
  const request = h.player.playEpisode(0, 0, detail);
  h.pending[0].resolve({ url: '/media/episode-1.mp4', kind: 'mp4' });
  await request;
  await flush();
  h.video.currentTime = 45;
  h.video.duration = 120;

  h.player.dispose();
  await flush();
  assert.equal(h.video.paused, true);
  assert.equal(h.video.src, '', '卸载后释放视频源');
  assert.equal(h.video.playCalls, 1, '卸载后不再触发新的播放请求');
  const saved = h.actions.filter((action) => action.type === 'history.add').at(-1)?.item;
  assert.ok(saved);
  assert.equal(saved.progress, 45);
  assert.equal(saved.duration, 120);
  assert.equal(saved.lineIndex, 0);
  assert.equal(saved.episodeIndex, 0);
  assert.equal(h.snapshot.history[0].progress, 45);

  // 重新打开（新控制器/新 video 元素）：从历史进度恢复，自动播放一次。
  const video2 = fakeVideo();
  const reopened = h.makePlayer(video2);
  reopened.attachVideo(video2);
  const replay = reopened.playEpisode(0, 0, detail);
  assert.equal(h.pending.length, 2);
  h.pending[1].resolve({ url: '/media/episode-1-again.mp4', kind: 'mp4' });
  await replay;
  await flush();
  video2.duration = 120;
  video2.emit('loadedmetadata');
  assert.equal(video2.currentTime, 45, '重新打开后恢复上次播放进度');
  assert.equal(video2.playCalls, 1, '重新打开只自动播放一次');
  assert.equal(reopened.getState().playing.episodeIndex, 0);
  reopened.dispose();

  // 自动连播：ended 只触发一次下一集请求，重复事件被忽略。
  const auto = makeHarness();
  const autoRequest = auto.player.playEpisode(0, 0, detail);
  auto.pending[0].resolve({ url: '/media/auto-1.mp4', kind: 'mp4' });
  await autoRequest;
  await flush();
  auto.video.currentTime = 120;
  auto.video.duration = 120;
  const callsBefore = auto.playCalls.length;
  auto.video.emit('ended');
  auto.video.emit('ended');
  assert.equal(auto.playCalls.length, callsBefore + 1, '自动连播只触发一次下一集请求');
  assert.equal(auto.pending.at(-1).input.episodeIndex, 1);
  auto.pending.at(-1).resolve({ url: '/media/auto-2.mp4', kind: 'mp4' });
  await flush();
  assert.equal(auto.player.getState().playing.episodeIndex, 1);
  assert.equal(auto.video.src, '/media/auto-2.mp4');
  assert.equal(auto.toasts.filter((item) => item.message === '本集已播完，自动播放下一集').length, 1);
  auto.player.dispose();
});

test('影视播放：HLS 致命错误标记失败并销毁实例，清晰度切换复用实例', async () => {
  const FakeHls = fakeHlsClass();
  const h = makeHarness();
  const video = fakeVideo();
  const player = h.makePlayer(video, { Hls: FakeHls });
  player.attachVideo(video);
  assert.equal(player.getState().hlsLevel, -1);
  const request = player.playEpisode(0, 0, detail);
  h.pending[0].resolve({ url: '/media/master.m3u8', kind: 'hls' });
  await request;
  await flush();
  const instance = FakeHls.instances[0];
  assert.equal(player.getHlsLevels().length, 2);
  player.selectLevel(1);
  assert.equal(instance.currentLevel, 1);
  assert.equal(player.getState().hlsLevel, 1);
  instance.emit('hlsManifestParsed');
  assert.equal(video.playCalls, 1);

  instance.emit('hlsError', null, { fatal: true, details: 'manifestParsingError' });
  assert.match(player.getState().playing.error, /视频流加载失败：manifestParsingError/);
  assert.equal(instance.destroyed, true);
  assert.equal(player.getHlsLevels().length, 0);
  player.dispose();
});
