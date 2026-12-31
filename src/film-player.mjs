// 影视播放控制器（与 React 界面无关）：播放请求序号、HLS 实例、线路/清晰度切换、
// 断点续播、历史进度与视频资源释放集中在这里。界面只负责渲染与转发用户操作。

function playerErrorText(error) {
  if (error && typeof error.message === 'string' && error.message) return error.message;
  return String(error ?? '未知错误');
}

function playerClock(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${minutes}:${String(secs).padStart(2, '0')}`;
}

export function createFilmPlayer(options = {}) {
  const {
    rpc = null,
    Hls = null,
    getSnapshot = () => null,
    onSnapshot = null,
    toast = () => {},
    isMounted = () => true,
  } = options;

  let hlsLib = Hls || null;
  let video = null;
  let hls = null;
  let requestSeq = 0;
  let connected = false;
  let playRequested = false;
  let pendingResume = 0;
  let lastSavedAt = -100;
  let disposed = false;
  let bound = [];
  let state = { playing: null, stageOpen: false, hlsLevel: -1 };
  const listeners = new Set();

  function notify(message, kind = 'ok') {
    if (!message || typeof toast !== 'function') return;
    try { toast(String(message).slice(0, 200), kind); } catch { /* 提示异常不影响播放 */ }
  }

  function emit() {
    for (const fn of [...listeners]) {
      try { fn(state); } catch { /* 单个界面订阅异常不影响其它订阅者 */ }
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return state;
  }

  function update(patch) {
    state = { ...state, ...patch };
    emit();
  }

  function updatePlaying(updater) {
    const next = typeof updater === 'function' ? updater(state.playing) : updater;
    update({ playing: next });
  }

  function destroyHls() {
    const current = hls;
    hls = null;
    if (current) {
      try { current.destroy(); } catch { /* 忽略清理异常 */ }
    }
  }

  function detachVideo() {
    connected = false;
    playRequested = false;
    destroyHls();
    if (video) {
      try { video.pause(); } catch { /* 忽略 */ }
      try { video.removeAttribute('src'); video.load(); } catch { /* 忽略 */ }
    }
  }

  function attemptPlay() {
    if (disposed || !connected || !state.playing || !video) return;
    playRequested = true;
    let promise;
    try { promise = video.play(); } catch { return; }
    if (promise && typeof promise.catch === 'function') {
      promise.catch((error) => {
        if (disposed || !connected || !state.playing) return;
        if (error && error.name === 'NotAllowedError') {
          playRequested = false;
          updatePlaying((current) => (current ? { ...current, autoplayBlocked: true } : current));
        }
      });
    }
  }

  function currentHistoryItem(playingNow, progress, duration) {
    return {
      siteId: playingNow.siteId,
      siteName: playingNow.detail.siteName || '',
      videoId: playingNow.videoId,
      title: playingNow.detail.name,
      poster: playingNow.detail.poster || '',
      year: playingNow.detail.year || '',
      category: playingNow.detail.category || '',
      lineIndex: playingNow.lineIndex,
      episodeIndex: playingNow.episodeIndex,
      lineName: playingNow.lineName || '',
      episodeName: playingNow.episodeName || '',
      progress: Math.max(0, Math.round(Number.isFinite(progress) ? progress : 0)),
      duration: Math.max(0, Math.round(Number.isFinite(duration) ? duration : 0)),
    };
  }

  function writeHistory(progress, duration, info = '') {
    const playingNow = state.playing;
    if (!playingNow || !playingNow.session || !rpc || typeof rpc.filmAction !== 'function') return;
    const item = currentHistoryItem(playingNow, progress, duration);
    Promise.resolve().then(() => rpc.filmAction({ type: 'history.add', item })).then((result) => {
      if (disposed || !isMounted()) return;
      if (result && result.state && typeof onSnapshot === 'function') onSnapshot(result.state);
      if (info) notify(info);
    }).catch(() => { /* 进度落盘失败不打扰播放 */ });
  }

  function saveCurrentHistory(ended = false) {
    const playingNow = state.playing;
    if (!connected || !playingNow || !playingNow.session || !video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const position = ended
      ? (duration > 0 ? duration : (video.currentTime || 0))
      : (video.currentTime || 0);
    writeHistory(position, duration);
  }

  function resumePointFor(detailNow, lineIndex, episodeIndex) {
    const snapshot = getSnapshot();
    const history = snapshot && Array.isArray(snapshot.history) ? snapshot.history : [];
    const saved = history.find((entry) => entry
      && entry.siteId === detailNow.siteId
      && entry.videoId === String(detailNow.id)
      && entry.lineIndex === lineIndex
      && entry.episodeIndex === episodeIndex);
    if (!saved) return 0;
    const progress = Number(saved.progress) || 0;
    const duration = Number(saved.duration) || 0;
    if (progress < 8) return 0;
    if (duration > 0 && progress >= duration - 5) return 0;
    return progress;
  }

  function startPlayback(session) {
    if (!video || disposed) return;
    connected = true;
    playRequested = true;
    lastSavedAt = -100;
    update({ hlsLevel: -1 });
    const url = session.url;
    if (session.kind === 'hls') {
      if (hlsLib && typeof hlsLib.isSupported === 'function' && hlsLib.isSupported()) {
        try {
          const instance = new hlsLib({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 40, backBufferLength: 60 });
          hls = instance;
          const Events = hlsLib.Events || {};
          instance.on(Events.ERROR || 'hlsError', (_event, data) => {
            if (!data || !data.fatal) return;
            if (disposed || !connected || !state.playing || hls !== instance) return;
            const message = `视频流加载失败：${data.details || data.type || '未知错误'}`;
            playRequested = false;
            updatePlaying((current) => (current ? { ...current, error: message } : current));
            try { instance.destroy(); } catch { /* 忽略 */ }
            if (hls === instance) hls = null;
          });
          instance.on(Events.MANIFEST_PARSED || 'hlsManifestParsed', () => {
            if (disposed || hls !== instance || !connected) return;
            // 关闭播放页后不再自动起播；重新打开后由 attemptPlay 继续。
            if (playRequested && state.stageOpen) attemptPlay();
            emit();
          });
          instance.loadSource(url);
          instance.attachMedia(video);
        } catch (error) {
          playRequested = false;
          const message = `无法初始化 HLS 播放器：${playerErrorText(error)}`;
          updatePlaying((current) => (current ? { ...current, error: message } : current));
        }
      } else if (typeof video.canPlayType === 'function' && video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
        attemptPlay();
      } else {
        playRequested = false;
        const message = '当前环境不支持 HLS 播放（缺少 MSE 支持）';
        updatePlaying((current) => (current ? { ...current, error: message } : current));
      }
    } else {
      video.src = url;
      attemptPlay();
    }
  }

  async function playEpisode(lineIndex, episodeIndex, detailNow = state.playing && state.playing.detail, { resume } = {}) {
    const detail = detailNow;
    const line = detail && detail.lines && detail.lines[lineIndex];
    const episode = line && line.episodes && line.episodes[episodeIndex];
    if (!detail || !line || !episode) {
      notify('剧集不存在，请重新选择', 'warn');
      return false;
    }
    if (disposed) return false;
    saveCurrentHistory();
    detachVideo();
    const seq = ++requestSeq;
    pendingResume = resume !== undefined
      ? Math.max(0, Number(resume) || 0)
      : resumePointFor(detail, lineIndex, episodeIndex);
    const next = {
      detail,
      siteId: detail.siteId,
      videoId: String(detail.id),
      lineIndex,
      episodeIndex,
      lineName: line.name || `线路${lineIndex + 1}`,
      episodeName: episode.name || `第${episodeIndex + 1}集`,
      session: null,
      loading: true,
      error: '',
      autoplayBlocked: false,
    };
    update({ playing: next, stageOpen: true });
    try {
      const session = await rpc.filmPlay({ siteId: detail.siteId, videoId: detail.id, lineIndex, episodeIndex });
      if (seq !== requestSeq || !state.playing || disposed || !isMounted()) return false;
      const resumeAt = pendingResume;
      updatePlaying((current) => (current ? {
        ...current,
        session,
        loading: false,
        lineName: session.lineName || current.lineName,
        episodeName: session.episodeName || current.episodeName,
      } : current));
      startPlayback(session);
      writeHistory(Math.max(0, Math.round(resumeAt)), 0);
      return true;
    } catch (error) {
      if (seq !== requestSeq || !state.playing || disposed || !isMounted()) return false;
      const message = playerErrorText(error);
      updatePlaying((current) => (current ? { ...current, loading: false, error: message } : current));
      return false;
    }
  }

  function retry() {
    const playingNow = state.playing;
    if (!playingNow || !playingNow.detail) return false;
    return playEpisode(playingNow.lineIndex, playingNow.episodeIndex, playingNow.detail);
  }

  function switchLine(lineIndex) {
    const playingNow = state.playing;
    if (!playingNow) return false;
    if (lineIndex === playingNow.lineIndex) return true;
    const resume = video && Number.isFinite(video.currentTime) && video.currentTime > 0 ? video.currentTime : 0;
    return playEpisode(lineIndex, playingNow.episodeIndex, playingNow.detail, { resume });
  }

  function selectLevel(index) {
    if (hls) { try { hls.currentLevel = index; } catch { /* 忽略 */ } }
    update({ hlsLevel: index });
  }

  function getHlsLevels() {
    return hls && Array.isArray(hls.levels) ? hls.levels : [];
  }

  function showStage() {
    if (!state.stageOpen) update({ stageOpen: true });
  }

  function closeStage() {
    if (!state.stageOpen) return;
    const playingNow = state.playing;
    if (playingNow && playingNow.loading) {
      // 播放地址还没返回就关闭播放页：让旧请求失效，回来后不会在后台重新起播。
      requestSeq += 1;
      pendingResume = 0;
      detachVideo();
      update({ playing: null, stageOpen: false, hlsLevel: -1 });
      return;
    }
    saveCurrentHistory();
    playRequested = false;
    update({ stageOpen: false });
    if (video) { try { video.pause(); } catch { /* 忽略 */ } }
  }

  function stop() {
    saveCurrentHistory();
    requestSeq += 1;
    pendingResume = 0;
    detachVideo();
    update({ playing: null, stageOpen: false, hlsLevel: -1 });
  }

  function isPlayingNow() {
    return !!state.playing && !!video && !video.paused && !video.ended;
  }

  function togglePlay() {
    const playingNow = state.playing;
    if (!video || !playingNow) return;
    if (video.paused) {
      if (playingNow.autoplayBlocked) {
        updatePlaying((current) => (current ? { ...current, autoplayBlocked: false } : current));
      }
      attemptPlay();
    } else {
      playRequested = false;
      try { video.pause(); } catch { /* 忽略 */ }
    }
  }

  function clearAutoplayBlocked() {
    if (state.playing && state.playing.autoplayBlocked) {
      updatePlaying((current) => (current ? { ...current, autoplayBlocked: false } : current));
    }
  }

  function resumePlayback() {
    attemptPlay();
  }

  function seekBy(delta) {
    if (!video) return;
    const limit = Number.isFinite(video.duration) && video.duration > 0
      ? Math.max(0, video.duration - 0.2)
      : Number.MAX_SAFE_INTEGER;
    const target = Math.min(Math.max(0, (Number(video.currentTime) || 0) + delta), limit);
    try { video.currentTime = target; } catch { /* 元数据尚未就绪 */ }
  }

  function seekFraction(fraction) {
    if (!video || !(video.duration > 0) || !Number.isFinite(video.duration)) return;
    try {
      video.currentTime = Math.min(Math.max(0, fraction * video.duration), Math.max(0, video.duration - 0.2));
    } catch { /* 忽略 */ }
  }

  function toggleMute() {
    if (video) video.muted = !video.muted;
  }

  function setVolume(value) {
    if (!video) return;
    video.volume = Math.min(1, Math.max(0, Number(value) || 0));
    if (video.volume > 0) video.muted = false;
  }

  function setRate(rate) {
    if (!video) return;
    try { video.playbackRate = rate; } catch { /* 忽略 */ }
  }

  function unbindVideo() {
    if (video && typeof video.removeEventListener === 'function') {
      for (const [name, listener] of bound) video.removeEventListener(name, listener);
    }
    bound = [];
  }

  function attachVideo(nextVideo) {
    if (video === nextVideo && bound.length > 0) return;
    unbindVideo();
    video = nextVideo || null;
    if (!video || typeof video.addEventListener !== 'function') return;

    const handlers = {
      loadedmetadata() {
        if (disposed || !connected || !state.playing || !video) return;
        if (pendingResume > 0) {
          const target = Number.isFinite(video.duration) && video.duration > 0
            ? Math.min(pendingResume, Math.max(0, video.duration - 1))
            : pendingResume;
          if (target > 0) {
            try {
              video.currentTime = target;
              notify(`已从 ${playerClock(target)} 继续播放`);
            } catch { /* 忽略跳转失败 */ }
          }
          pendingResume = 0;
        }
      },
      playing() {
        if (disposed || !connected || !state.playing) return;
        if (state.playing.autoplayBlocked) {
          updatePlaying((current) => (current ? { ...current, autoplayBlocked: false } : current));
        }
      },
      timeupdate() {
        if (disposed || !connected || !state.playing || !video || !video.currentTime) return;
        if (video.currentTime - lastSavedAt >= 15) {
          lastSavedAt = video.currentTime;
          saveCurrentHistory();
        }
      },
      pause() {
        if (!disposed && connected) saveCurrentHistory();
      },
      ended() {
        if (disposed || !connected || !state.playing) return;
        saveCurrentHistory(true);
        const playingNow = state.playing;
        const episodes = (playingNow.detail && playingNow.detail.lines
          && playingNow.detail.lines[playingNow.lineIndex]
          && playingNow.detail.lines[playingNow.lineIndex].episodes) || [];
        if (playingNow.episodeIndex + 1 < episodes.length) {
          notify('本集已播完，自动播放下一集');
          playEpisode(playingNow.lineIndex, playingNow.episodeIndex + 1, playingNow.detail);
        } else {
          notify('本线路已播放完毕');
        }
      },
      error() {
        const playingNow = state.playing;
        if (disposed || !connected || !playingNow || !playingNow.session || !video || video.error == null) return;
        if (hls) return;
        const message = `视频加载失败（错误码 ${video.error.code}）`;
        updatePlaying((current) => (current ? { ...current, error: message } : current));
      },
    };
    for (const [name, handler] of Object.entries(handlers)) {
      const listener = (event) => handler(event);
      video.addEventListener(name, listener);
      bound.push([name, listener]);
    }
    const uiEvents = ['timeupdate', 'durationchange', 'volumechange', 'play', 'pause', 'ratechange', 'progress', 'seeking', 'seeked', 'loadedmetadata', 'emptied'];
    for (const name of uiEvents) {
      const listener = () => emit();
      video.addEventListener(name, listener);
      bound.push([name, listener]);
    }
  }

  function setHls(nextHls) {
    hlsLib = nextHls || null;
  }

  function dispose() {
    if (disposed) return;
    saveCurrentHistory();
    disposed = true;
    requestSeq += 1;
    connected = false;
    playRequested = false;
    pendingResume = 0;
    destroyHls();
    if (video) {
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch { /* 忽略 */ }
    }
    unbindVideo();
    listeners.clear();
  }

  return {
    subscribe, getState, attachVideo, setHls, getHlsLevels,
    playEpisode, retry, switchLine, selectLevel,
    showStage, closeStage, stop, isPlayingNow, togglePlay, clearAutoplayBlocked,
    resumePlayback, seekBy, seekFraction, toggleMute, setVolume, setRate, dispose,
  };
}
