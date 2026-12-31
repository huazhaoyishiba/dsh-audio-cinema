// 播放器控制器（与界面无关，纯浏览器脚本，由构建脚本内联进 client.js）。
// 不持有任何 DOM 引用以外的框架状态，面板卸载后音乐继续播放。

import { lifetime, refreshRows } from './session/store.mjs';
import { trackKey as keyOf } from './track-key.mjs';

const MAX_SAVED_QUEUE = 300;
const PREFS_KEY = 'audiocinema.player.v1';

/**
 * DSH 桌面端页面运行在 dsh-app: 自定义协议下，经该协议转发的 <audio> 流拿不到可寻址范围
 * （seekable 只有 0-0），给 currentTime 赋值会被浏览器钳回 0，表现为快进/拖动后从头播放。
 * 非 HTTP(S) 环境先把音频完整取成 Blob URL，让播放器获得正常的时间轴；Web 端继续流式播放。
 */
export function shouldBufferAudioSource(protocol) {
  return !!protocol && protocol !== 'http:' && protocol !== 'https:';
}

/** 解析 LRC 歌词，返回按时间排序的 [{time, text}]；无时间戳时整段作为静态歌词。 */
export function parseLrc(input) {
  if (typeof input !== 'string' || !input.trim()) return [];
  const lines = [];
  let offset = 0;
  const offsetMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(input);
  if (offsetMatch) offset = Number(offsetMatch[1]) / 1000;
  const stamp = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  for (const raw of input.split(/\r?\n/)) {
    const times = [];
    let match;
    stamp.lastIndex = 0;
    while ((match = stamp.exec(raw)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = match[3] ? Number(match[3].padEnd(3, '0').slice(0, 3)) / 1000 : 0;
      times.push(minutes * 60 + seconds + fraction);
    }
    const text = raw.replace(stamp, '').replace(/^\[[a-z]+:.*?\]\s*/i, '').trim();
    if (times.length === 0 || !text) continue;
    for (const time of times) lines.push({ time: Math.max(0, time - offset), text });
  }
  lines.sort((a, b) => a.time - b.time);
  if (lines.length > 0) return lines;
  // 没有时间戳：当作纯文本歌词静态展示。
  return input.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((text) => ({ time: -1, text }));
}

export function createPlayer({ rpc, audio, storage = null, onToast = null }) {
  const listeners = new Set();
  const state = {
    ready: false,
    filmOpen: false,
    busy: false,
    snapshot: null,
    view: 'search',
    keyword: '',
    provider: '',
    result: [],
    resultPage: 0,
    resultHasMore: false,
    resultKeyword: '',
    searching: false,
    get searchPending() { return searchTimer !== null || this.searching; },
    searchError: '',
    queue: [],
    queueIndex: -1,
    status: 'idle', // idle | resolving | playing | paused | error
    error: '',
    playbackProvider: '',
    position: 0,
    duration: 0,
    volume: 0.8,
    muted: false,
    mode: 'list',
    lyricsOpen: false,
    floatLyrics: false, // 悬浮歌词（“词”按钮）：浮在窗口上层的当前句 + 下一句，与歌词详情页互不影响
    lyrics: { loading: false, lines: [], current: -1, error: '' },
    queueOpen: false,
    importOpen: false,
    importBusy: false,
    importError: '',
    toasts: [],
  };
  let searchSeq = 0;
  let searchTimer = null;
  let resolveSeq = 0;
  let lyricSeq = 0;
  let failStreak = 0;
  let mediaRequest = null;
  let loadAbort = null;
  let mediaObjectUrl = '';
  let toastSeq = 0;
  let toastTimer = null;
  let prefs = {};

  function abortAudioLoad() {
    if (!loadAbort) return;
    try { loadAbort.abort(); } catch { /* 忽略 */ }
    loadAbort = null;
  }

  function releaseObjectUrl() {
    if (!mediaObjectUrl) return;
    try { URL.revokeObjectURL(mediaObjectUrl); } catch { /* 忽略 */ }
    mediaObjectUrl = '';
  }

  function subscribe(fn, { progress = true } = {}) {
    const listener = { fn, progress };
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function emit(change = 'state') {
    for (const { fn, progress } of [...listeners]) {
      if (change === 'progress' && !progress) continue;
      try { fn(state); } catch { /* 界面异常不影响播放 */ }
    }
  }
  const set = (patch) => { Object.assign(state, patch); emit(); };

  function savePosition() {
    if (!storage || !currentTrack()) return;
    try {
      storage.setItem(PREFS_KEY + '.position', JSON.stringify({ key: keyOf(currentTrack()), seconds: state.position }));
    } catch { /* 本地存储不可用 */ }
  }

  function persist() {
    if (!storage) return;
    try {
      // 存储限制只影响本地副本。长队列保留当前歌曲及附近曲目，并换算副本索引。
      const start = Math.max(0, Math.min(state.queue.length - MAX_SAVED_QUEUE, state.queueIndex - Math.floor(MAX_SAVED_QUEUE / 2)));
      storage.setItem(PREFS_KEY, JSON.stringify({
        volume: state.volume, muted: state.muted, mode: state.mode,
        provider: state.provider, sourceId: state.snapshot?.activeSourceId, position: state.position,
        queue: state.queue.slice(start, start + MAX_SAVED_QUEUE), queueIndex: state.queueIndex - start,
      }));
    } catch { /* 存储空间不足时忽略 */ }
  }

  function loadPrefs() {
    if (!storage) return {};
    try {
      const parsed = JSON.parse(storage.getItem(PREFS_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch { return {}; }
  }

  function toast(text, kind = 'info', group = '') {
    if (typeof onToast === 'function') {
      try {
        onToast({ text: String(text ?? ''), kind, group });
        return;
      } catch { /* 通知桥异常时退回播放器本地轻提示 */ }
    }
    const current = state.toasts[0];
    const same = current?.text === text && current?.kind === kind && current?.group === group;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      state.toasts = [];
      emit();
    }, kind === 'error' ? 5200 : 2800);
    if (!same) {
      state.toasts = [{ id: ++toastSeq, text, kind, group }];
      emit();
    }
  }

  const currentTrack = () => (state.queueIndex >= 0 && state.queueIndex < state.queue.length ? state.queue[state.queueIndex] : null);
  const errorText = (error) => (error && error.message ? error.message : String(error ?? '未知错误')).replace(/^Error:\s*/, '');

  function isFavorite(track) {
    const list = state.snapshot?.favorites ?? [];
    const key = keyOf(track);
    return list.some((item) => keyOf(item) === key);
  }

  function applySnapshot(snapshot, { reimported = false } = {}) {
    // 同编号重新导入也可能替换脚本。旧请求和防抖定时器不能跨音源生效。
    if (reimported || (state.snapshot && state.snapshot.activeSourceId !== snapshot.activeSourceId)) {
      resetSearchResults();
      state.provider = '';
    }
    state.snapshot = snapshot;
    const active = snapshot.sources.find((item) => item.id === snapshot.activeSourceId) ?? null;
    if (!active || !active.providers.some((item) => item.id === state.provider)) {
      state.provider = active?.providers[0]?.id ?? '';
    }
    emit();
  }

  async function refreshLibrary() {
    const previous = state.snapshot;
    try {
      const next = await rpc.state();
      if (state.snapshot !== previous) return;
      if (!previous) state.error = '';
      applySnapshot(next);
      toast('已刷新', 'ok', 'library-refresh');
    } catch (error) {
      toast('刷新失败：' + errorText(error), 'error', 'library-refresh');
    }
  }

  async function init() {
    prefs = loadPrefs();
    if (typeof prefs.volume === 'number' && prefs.volume >= 0 && prefs.volume <= 1) state.volume = prefs.volume;
    if (typeof prefs.muted === 'boolean') state.muted = prefs.muted;
    if (['list', 'single', 'shuffle'].includes(prefs.mode)) state.mode = prefs.mode;
    if (Array.isArray(prefs.queue)) {
      state.queue = prefs.queue.filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string').slice(0, MAX_SAVED_QUEUE);
      state.queueIndex = Number.isInteger(prefs.queueIndex) && prefs.queueIndex >= 0 && prefs.queueIndex < state.queue.length ? prefs.queueIndex : -1;
    }
    try {
      const progress = JSON.parse(storage?.getItem(PREFS_KEY + '.position') || 'null');
      if (currentTrack() && progress?.key === keyOf(currentTrack())) prefs.position = progress.seconds;
    } catch { /* 忽略损坏的进度 */ }
    if (currentTrack() && Number.isFinite(prefs.position) && prefs.position > 0) {
      state.duration = Number(currentTrack().duration) || 0;
      state.position = state.duration && prefs.position >= state.duration ? 0 : prefs.position;
    }
    audio.volume = state.volume;
    audio.muted = state.muted;
    try {
      const snapshot = await rpc.state();
      if (prefs.sourceId === snapshot.activeSourceId) state.provider = prefs.provider || '';
      applySnapshot(snapshot);
      if (!snapshot.sources.some((item) => item.id === snapshot.activeSourceId)) state.view = 'search';
      state.volume = snapshot.settings.volume ?? state.volume;
      state.mode = snapshot.settings.playMode ?? state.mode;
      audio.volume = state.volume;
    } catch (error) {
      state.error = `音源服务未就绪：${errorText(error)}`;
    }
    state.ready = true;
    emit();
  }

  // ---- 播放核心 ----

  function resetLyrics() {
    lyricSeq += 1;
    state.lyrics = { loading: false, lines: [], current: -1, error: '' };
  }

  async function loadLyric(track, seq) {
    const myLyricSeq = ++lyricSeq;
    state.lyrics = { loading: true, lines: [], current: -1, error: '' };
    emit();
    try {
      const result = await rpc.lyric({ track });
      if (myLyricSeq !== lyricSeq || seq !== resolveSeq) return;
      if (result.cover) {
        const trackKey = keyOf(track);
        const index = state.queue.findIndex((item) => keyOf(item) === trackKey);
        if (index >= 0 && state.queue[index].cover !== result.cover) {
          state.queue = state.queue.map((item, itemIndex) => (itemIndex === index ? { ...item, cover: result.cover } : item));
          persist();
        }
        const current = state.snapshot;
        if (current) {
          const missing = (list) => (list ?? []).some((item) => keyOf(item) === trackKey && !item.cover);
          if (missing(current.history) || missing(current.favorites)) {
            const patch = (list) => (list ?? []).map((item) => (keyOf(item) === trackKey && !item.cover ? { ...item, cover: result.cover } : item));
            state.snapshot = { ...current, history: patch(current.history), favorites: patch(current.favorites) };
            rpc.action({ type: 'track.cover', track: { ...track, cover: result.cover } }).then((next) => { applySnapshot(next); }).catch(() => {});
          }
        }
      }
      const lines = result.lyric ? parseLrc(result.lyric) : [];
      state.lyrics = { loading: false, lines, current: -1, error: lines.length ? '' : (result.error || '暂无歌词') };
    } catch (error) {
      if (myLyricSeq !== lyricSeq || seq !== resolveSeq) return;
      state.lyrics = { loading: false, lines: [], current: -1, error: errorText(error) };
    }
    updateCurrentLyric();
    emit();
  }

  function updateCurrentLyric() {
    const lines = state.lyrics.lines;
    if (!lines.length) return;
    if (lines[0].time < 0) { state.lyrics.current = 0; return; }
    const at = state.position + 0.25;
    let index = -1;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].time <= at) index = i; else break;
    }
    state.lyrics.current = index;
  }

  function playbackFailed(seq, message, auto) {
    if (seq !== resolveSeq || state.status === 'error') return;
    mediaRequest = null;
    failStreak += 1;
    set({ status: 'error', error: message });
    toast('《' + currentTrack().title + '》' + message, 'error', 'playback');
    // 手动选曲失败时留在本曲。连续播放遇到限流或连续失败时停止自动推进。
    if (!auto || state.queue.length < 2 || failStreak >= 2 || /请求过于频繁/.test(message)) return;
    const timer = setTimeout(() => {
      if (seq === resolveSeq && state.status === 'error') playAt(nextIndexByMode(false), { auto: true });
    }, 1400);
    timer.unref?.();
  }

  function mediaFailed(request, error) {
    if (!request || request !== mediaRequest || request.seq !== resolveSeq) return;
    if (error?.name === 'AbortError') return;
    if (error?.name === 'NotAllowedError') {
      playbackFailed(request.seq, '浏览器阻止了自动播放，请点击播放按钮', false);
    } else if (request.cached) {
      // 一个加载失败可能同时触发 audio.error 和 play() 拒绝。新序号使旧回调失效。
      return playAt(state.queueIndex, { auto: request.auto, refresh: true });
    } else {
      playbackFailed(request.seq, '音频加载失败，请检查音源或网络', request.auto);
    }
  }

  async function playAt(index, { auto = false, refresh = false, resume = 0 } = {}) {
    if (state.filmOpen) return;
    const track = state.queue[index];
    if (!track) return;
    const seq = ++resolveSeq;
    mediaRequest = null;
    abortAudioLoad();
    releaseObjectUrl();
    audio.pause();
    state.queueIndex = index;
    state.status = 'resolving';
    state.error = '';
    state.playbackProvider = '';
    state.position = resume;
    savePosition();
    state.duration = Number(track.duration) || 0;
    state.toasts = state.toasts.filter(item => item.group !== 'playback');
    resetLyrics();
    persist();
    emit();
    let resolved;
    try {
      resolved = await rpc.resolve(refresh ? { track, refresh: true } : { track });
    } catch (error) {
      playbackFailed(seq, errorText(error), auto);
      return;
    }
    if (seq !== resolveSeq) return;
    const request = { seq, auto, cached: !refresh && resolved.cached === true };
    mediaRequest = request;
    state.playbackProvider = resolved.provider || track.provider;
    let sourceUrl = resolved.url;
    let controller = null;
    try {
      const protocol = typeof window !== 'undefined' && window.location ? window.location.protocol : '';
      if (shouldBufferAudioSource(protocol)) {
        controller = new AbortController();
        loadAbort = controller;
        const response = await fetch(resolved.url, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(`音频加载失败（HTTP ${response.status}）`);
        const blob = await response.blob();
        if (loadAbort === controller) loadAbort = null;
        controller = null;
        if (!blob.size) throw new Error('音频资源为空');
        if (seq !== resolveSeq || mediaRequest !== request) return;
        sourceUrl = URL.createObjectURL(blob);
        mediaObjectUrl = sourceUrl;
      }
      if (seq !== resolveSeq || mediaRequest !== request) return;
      audio.src = sourceUrl;
      audio.currentTime = resume;
      audio.volume = state.volume;
      audio.muted = state.muted;
      await audio.play();
    } catch (error) {
      if (controller && loadAbort === controller) loadAbort = null;
      if (error?.name === 'AbortError' || seq !== resolveSeq || mediaRequest !== request) return;
      return mediaFailed(request, error);
    }
    if (mediaRequest !== request) return;
    recordHistory(track);
    loadLyric(track, seq).catch(() => {});
  }

  function recordHistory(track) {
    const snapshot = state.snapshot;
    if (!snapshot) return;
    const key = keyOf(track);
    snapshot.history = [track, ...snapshot.history.filter((item) => keyOf(item) !== key)].slice(0, 200);
    rpc.action({ type: 'history.add', track }).then((next) => { applySnapshot(next); }).catch(() => {});
  }

  function nextIndexByMode(auto) {
    const count = state.queue.length;
    if (!count) return -1;
    if (state.mode === 'single' && auto) return state.queueIndex;
    if (state.mode === 'shuffle' && count > 1) {
      let index = state.queueIndex;
      for (let i = 0; i < 8 && index === state.queueIndex; i += 1) index = Math.floor(Math.random() * count);
      if (index === state.queueIndex) index = (state.queueIndex + 1) % count;
      return ((index % count) + count) % count;
    }
    return (state.queueIndex + 1) % count;
  }

  function playList(tracks, index = 0) {
    if (state.filmOpen || !Array.isArray(tracks) || !tracks[index]) return;
    failStreak = 0;
    state.queue = tracks.slice();
    playAt(index);
  }

  /** 只暂停音频，不改队列（切到影视播放时调用；回来后点播放即可续播）。 */
  function pause() {
    if (state.status === 'resolving' || state.status === 'error') {
      abortAudioLoad();
      resolveSeq += 1;
      mediaRequest = null;
      if (state.status === 'resolving') set({ status: 'idle' });
    }
    try { if (audio && !audio.paused) audio.pause(); } catch { /* 忽略 */ }
  }

  function setFilmOpen(open) {
    if (state.filmOpen === open) return;
    state.filmOpen = open;
    if (open) pause();
    emit();
  }

  function togglePlay() {
    if (state.filmOpen) return;
    if (state.status === 'playing') { audio.pause(); return; }
    if (state.status === 'paused') {
      const played = audio.play();
      if (played && typeof played.catch === 'function') played.catch((error) => set({ status: 'error', error: errorText(error) }));
      return;
    }
    if (state.status === 'idle') {
      if (state.queue.length) playAt(Math.max(state.queueIndex, 0), { resume: state.position });
      else toast('先从搜索、收藏或历史中选择一首歌');
      return;
    }
    if (state.status === 'error' && currentTrack()) { failStreak = 0; playAt(state.queueIndex); }
  }

  function next() {
    if (!state.queue.length) return;
    failStreak = 0;
    const index = state.queue.length === 1 && state.mode !== 'shuffle' ? state.queueIndex : nextIndexByMode(false);
    if (index === state.queueIndex) { audio.currentTime = 0; playAt(index); } else playAt(index);
  }

  function prev() {
    if (!state.queue.length) return;
    if (state.position > 3 && state.status !== 'error') { seek(0); return; }
    failStreak = 0;
    const index = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
    playAt(index);
  }

  function seek(seconds) {
    const target = Math.max(0, Math.min(Number(seconds) || 0, state.duration || Number(seconds) || 0));
    if (state.status === 'playing' || state.status === 'paused') {
      try { audio.currentTime = target; } catch { /* 元数据尚未就绪 */ }
      state.position = target;
      updateCurrentLyric();
      emit('progress');
    }
  }

  let volumeTimer = null;
  function flushVolume() {
    if (volumeTimer === null) return;
    clearTimeout(volumeTimer);
    volumeTimer = null;
    persist();
    if (state.snapshot) rpc.action({ type: 'settings.update', settings: { volume: state.volume } }).catch(() => {});
  }

  function setVolume(value) {
    const volume = Math.max(0, Math.min(1, Number(value) || 0));
    state.volume = Math.round(volume * 100) / 100;
    audio.volume = state.volume;
    if (state.volume > 0 && audio.muted) { audio.muted = false; state.muted = false; }
    clearTimeout(volumeTimer);
    volumeTimer = setTimeout(flushVolume, 250);
    emit();
  }

  function toggleMute() {
    state.muted = !audio.muted;
    audio.muted = state.muted;
    persist();
    emit();
  }

  function cycleMode() {
    const order = ['list', 'single', 'shuffle'];
    state.mode = order[(order.indexOf(state.mode) + 1) % order.length];
    persist();
    emit();
    if (state.snapshot) rpc.action({ type: 'settings.update', settings: { playMode: state.mode } }).then(applySnapshot).catch(() => {});
  }

  async function setQuality(quality) {
    if (!state.snapshot) return;
    try { applySnapshot(await rpc.action({ type: 'settings.update', settings: { quality } })); }
    catch (error) { toast(errorText(error), 'error'); }
  }

  // ---- 搜索与音源 ----

  function clearSearchTimer() {
    if (searchTimer !== null) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  function scheduleSearch(delay = 320) {
    clearSearchTimer();
    if (!state.keyword.trim()) {
      search();
      return;
    }
    searchTimer = setTimeout(() => {
      searchTimer = null;
      search();
    }, delay);
  }

  let searchUpdatedAt = 0;
  function refreshSearch() {
    if (!state.searchPending && state.resultPage && state.resultKeyword === state.keyword.trim()
      && Date.now() - searchUpdatedAt >= lifetime.search) return search({ silent: true });
  }

  async function search({ append = false, silent = false } = {}) {
    if (!append) clearSearchTimer();
    const keyword = state.keyword.trim();
    if (!keyword) {
      searchSeq += 1;
      set({ result: [], resultKeyword: '', resultHasMore: false, resultPage: 0, searchError: '', searching: false });
      return;
    }
    const active = state.snapshot?.sources.find((item) => item.id === state.snapshot.activeSourceId);
    if (!active) {
      searchSeq += 1;
      state.searching = false;
      state.result = [];
      state.resultKeyword = '';
      state.resultHasMore = false;
      state.searchError = state.snapshot ? '还没有可用的音源，请先导入落雪音乐自定义源脚本（.js）或音源配置' : '音源服务尚未就绪，请稍后再试';
      emit();
      return;
    }
    if (append && (!state.resultHasMore || state.searching)) return;
    if (append && keyword !== state.resultKeyword) return;
    const seq = ++searchSeq;
    const page = append ? state.resultPage + 1 : 1;
    if (!append && !silent) {
      // 新一轮查询先清掉旧关键词的结果，避免请求中或失败后仍展示上一次的列表。
      state.result = [];
      state.resultKeyword = keyword;
      state.resultHasMore = false;
      state.resultPage = 0;
    }
    state.searching = true;
    state.searchError = '';
    emit();
    try {
      const result = await rpc.search({ keyword, page, limit: 30, provider: state.provider || undefined });
      if (seq !== searchSeq) return;
      let tracks = result.tracks;
      if (append) {
        const seen = new Set(state.result.map(keyOf));
        tracks = [...state.result, ...tracks.filter((item) => !seen.has(keyOf(item)))];
      }
      searchUpdatedAt = Date.now();
      if (silent && state.resultPage > 1) {
        state.result = refreshRows(state.result, tracks, keyOf);
      } else {
        state.result = tracks;
        state.resultPage = result.page;
        state.resultHasMore = result.hasMore;
      }
      state.resultKeyword = keyword;
    } catch (error) {
      if (seq !== searchSeq) return;
      if (!silent) state.searchError = errorText(error);
    }
    state.searching = false;
    emit();
  }

  function invalidateSearch() {
    clearSearchTimer();
    searchSeq += 1;
    state.searching = false;
  }

  function cancelSearch() {
    invalidateSearch();
    emit();
  }

  function resetSearchResults() {
    invalidateSearch();
    Object.assign(state, { result: [], resultPage: 0, resultHasMore: false, resultKeyword: '', searchError: '' });
  }

  function setKeyword(keyword, { autoSearch = true } = {}) {
    const next = String(keyword ?? '');
    if (next.trim() !== state.keyword.trim()) resetSearchResults();
    state.keyword = next;
    if (state.searchError) state.searchError = '';
    if (autoSearch) scheduleSearch();
    else clearSearchTimer();
    emit();
  }

  function setProvider(provider) {
    if (provider !== state.provider) resetSearchResults();
    state.provider = provider;
    persist();
    emit();
    if (state.keyword.trim() && state.view === 'search') search();
  }

  function setView(view) {
    if (state.view === view) return;
    state.view = view;
    emit();
  }

  async function toggleFavorite(track) {
    try {
      const before = isFavorite(track);
      applySnapshot(await rpc.action({ type: 'favorite.toggle', track }));
      toast(before ? '已取消收藏' : '已加入收藏');
    } catch (error) { toast(errorText(error), 'error'); }
  }

  async function clearHistory() {
    try { applySnapshot(await rpc.action({ type: 'history.clear' })); toast('已清空播放历史'); }
    catch (error) { toast(errorText(error), 'error'); }
  }

  async function importSource({ url = '', text = '' } = {}) {
    if (state.importBusy) return false;
    state.importBusy = true;
    state.importError = '';
    emit();
    try {
      const input = url.trim() ? { url: url.trim() } : { text };
      const next = await rpc.action({ type: 'source.import', input });
      state.importBusy = false;
      state.importOpen = false;
      if (state.view === 'sources') state.view = 'search';
      applySnapshot(next, { reimported: true });
      toast('音源已导入并生效');
      return true;
    } catch (error) {
      state.importBusy = false;
      state.importError = errorText(error);
      emit();
      toast(errorText(error), 'error');
      return false;
    }
  }

  async function activateSource(id) {
    try {
      applySnapshot(await rpc.action({ type: 'source.setActive', id }));
      toast('已切换当前音源');
    } catch (error) { toast(errorText(error), 'error'); }
  }

  async function removeSource(id) {
    try {
      const next = await rpc.action({ type: 'source.remove', id });
      if (!next.activeSourceId) state.view = 'search';
      applySnapshot(next);
      toast('音源已移除');
    }
    catch (error) { toast(errorText(error), 'error'); }
  }

  function openImport(open = true) {
    state.importOpen = open;
    state.importError = '';
    emit();
  }

  // ---- 音频元素事件 ----

  let savedAt = 0;
  const onTime = () => {
    state.position = audio.currentTime || 0;
    if (Date.now() - savedAt >= 15000) { savedAt = Date.now(); savePosition(); }
    if (Number.isFinite(audio.duration) && audio.duration > 0 && Math.abs(audio.duration - state.duration) > 0.2) state.duration = audio.duration;
    updateCurrentLyric();
    emit('progress');
  };
  const onMeta = () => { if (Number.isFinite(audio.duration) && audio.duration > 0) { state.duration = audio.duration; emit('progress'); } };
  const onPlaying = () => { if (!mediaRequest) return; failStreak = 0; set({ status: 'playing', error: '' }); };
  const onPause = () => { if (state.status === 'playing') { set({ status: 'paused' }); savePosition(); } };
  const onWaiting = () => { /* 缓冲中：保持现有状态 */ };
  const onEnded = () => {
    if (!mediaRequest || state.filmOpen) return;
    if (state.mode === 'single') { audio.currentTime = 0; const played = audio.play(); if (played && played.catch) played.catch(() => {}); return; }
    if (!state.queue.length) { set({ status: 'paused', position: state.duration }); return; }
    const index = nextIndexByMode(true);
    playAt(index, { auto: true });
  };
  const onError = () => { if (audio.src) mediaFailed(mediaRequest, audio.error); };
  const onVolume = () => { state.muted = audio.muted; emit(); };

  const bound = { timeupdate: onTime, loadedmetadata: onMeta, durationchange: onMeta, playing: onPlaying, pause: onPause, waiting: onWaiting, ended: onEnded, error: onError, volumechange: onVolume };

  function bind() {
    if (!audio.addEventListener) return () => {};
    for (const [event, handler] of Object.entries(bound)) audio.addEventListener(event, handler);
    return () => { for (const [event, handler] of Object.entries(bound)) audio.removeEventListener(event, handler); };
  }

  function toggleLyrics(open) {
    state.lyricsOpen = open === undefined ? !state.lyricsOpen : !!open;
    emit();
  }

  /** 悬浮歌词开关：没有在播歌曲时不打开（“词”按钮此时也是禁用态）。 */
  function toggleFloatLyrics(open) {
    const next = open === undefined ? !state.floatLyrics : !!open;
    if (next && !currentTrack()) return;
    state.floatLyrics = next;
    emit();
  }

  function toggleQueue(open) {
    state.queueOpen = open === undefined ? !state.queueOpen : !!open;
    emit();
  }

  function removeFromQueue(index) {
    if (index < 0 || index >= state.queue.length) return;
    const removingCurrent = index === state.queueIndex;
    state.queue = state.queue.filter((_, i) => i !== index);
    if (!state.queue.length) {
      abortAudioLoad();
      releaseObjectUrl();
      resolveSeq += 1; mediaRequest = null;
      audio.pause(); audio.removeAttribute?.('src'); if (audio.load) audio.load();
      state.queueIndex = -1; state.status = 'idle'; state.position = 0; state.duration = 0;
      state.lyricsOpen = false;
      state.floatLyrics = false;
      resetLyrics();
    } else if (index < state.queueIndex) state.queueIndex -= 1;
    else if (removingCurrent) { state.queueIndex = Math.min(index, state.queue.length - 1); persist(); emit(); playAt(state.queueIndex); return; }
    persist(); emit();
  }

  function dispose() {
    clearTimeout(toastTimer);
    savePosition();
    flushVolume();
    abortAudioLoad();
    releaseObjectUrl();
  }

  return {
    state, audio, init, bind, subscribe,
    currentTrack, isFavorite, keyOf,
    setFilmOpen, togglePlay, pause, next, prev, seek, setVolume, toggleMute, cycleMode, setQuality,
    search, refreshLibrary, refreshSearch, cancelSearch, setKeyword, setProvider, setView,
    toggleFavorite, clearHistory, importSource, activateSource, removeSource, openImport,
    toggleLyrics, toggleFloatLyrics, toggleQueue, removeFromQueue, playList, playAt, toast, dispose,
  };
}
