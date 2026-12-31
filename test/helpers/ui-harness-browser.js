// 浏览器内测试夹具：用真实 React DOM 挂载 lib/client.js 注册的界面，RPC 全部走内存模拟，不访问第三方服务。
// 由 test/ui-playback.test.mjs 注入页面执行；只存在于测试环境，不进入发布包。
(function () {
  const SILENT_SECONDS = 36;

  function silentWavDataUrl(seconds, sampleRate) {
    const bytes = sampleRate * seconds;
    const buffer = new ArrayBuffer(44 + bytes);
    const view = new DataView(buffer);
    const write = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, 'RIFF');
    view.setUint32(4, 36 + bytes, true);
    write(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    write(36, 'data');
    view.setUint32(40, bytes, true);
    for (let i = 0; i < bytes; i += 1) view.setUint8(44 + i, 128);
    let binary = '';
    const chunk = 0x8000;
    const raw = new Uint8Array(buffer);
    for (let i = 0; i < raw.length; i += chunk) binary += String.fromCharCode.apply(null, raw.subarray(i, i + chunk));
    return 'data:audio/wav;base64,' + btoa(binary);
  }

  function buildLrc() {
    const lines = [];
    for (let i = 0; i < 15; i += 1) {
      const time = i * 2.5;
      const mm = String(Math.floor(time / 60)).padStart(2, '0');
      const ss = String(Math.floor(time % 60)).padStart(2, '0');
      const cs = String(Math.round((time % 1) * 100)).padStart(2, '0');
      lines.push(`[${mm}:${ss}.${cs}]第 ${i + 1} 句`);
    }
    return lines.join('\n');
  }

  function makeTrack(playlistId, index, provider = 'kw') {
    return {
      id: `pl-${playlistId}-${index}`,
      title: `歌单${playlistId} 曲目${index + 1}`,
      artist: `歌手${(index % 5) + 1}`,
      album: '测试专辑',
      duration: SILENT_SECONDS,
      provider,
      sourceId: 'demo',
      cover: '',
      raw: {},
    };
  }

  function makePlaylists(tagId, page = 1, total = 80, duplicateFirst = false, pageTwoNewer = false) {
    const items = [];
    const pageSize = 80;
    const start = (page - 1) * pageSize;
    const count = Math.max(0, Math.min(pageSize, total - start));
    for (let offset = 0; offset < count; offset += 1) {
      const i = start + offset;
      items.push({
        id: String(5000 - i),
        name: `分类${tagId} 歌单 ${i + 1}`,
        creator: `创建者${(i % 7) + 1}`,
        total: 120,
        plays: 100000 - i * 1000,
        cover: '',
      });
    }
    if (pageTwoNewer && page === 2) {
      for (let offset = 0; offset < items.length; offset += 1) {
        items[offset].id = String(9000 - offset);
        items[offset].plays = 200000 - offset * 1000;
      }
    }
    if (duplicateFirst && page === 2 && total > 0) {
      items.unshift({
        id: '5000', name: `分类${tagId} 歌单 1`, creator: '创建者1', total: 120, plays: 100000, cover: '',
      });
    }
    return items;
  }

  function makeSnapshot() {
    return {
      schemaVersion: 1,
      sources: [{
        id: 'demo', name: '演示音源', description: '离线回归测试音源', author: 'test', homepage: '', builtin: '',
        kind: 'lx', providers: [{ id: 'kw', name: '酷我音乐' }, { id: 'tx', name: 'QQ音乐' }],
        qualitys: ['128k', '320k'], origin: { type: 'text' }, importedAt: 1,
      }],
      activeSourceId: 'demo',
      settings: { quality: '128k', volume: 0.8, playMode: 'list' },
      favorites: [],
      history: [],
      platforms: [{
        id: 'kw',
        playlists: {
          pageSize: 80,
          defaultSort: 'new',
          groups: [
            { label: '热门标签', tags: [{ id: '366', name: '运动' }, { id: '2200', name: '情歌' }] },
            { label: '场景', tags: [{ id: '366', name: '运动' }, { id: '376', name: '开车' }] },
          ],
          sorts: [
            { id: 'hot', label: '最热', basis: 'plays', orderText: '按播放量从高到低', title: '已加载的歌单按播放量从高到低排序（新加载的页追加在后）' },
            { id: 'new', label: '最新', basis: 'id', orderText: '按歌单编号从大到小', title: '已加载的歌单按歌单编号从大到小排序（新加载的页追加在后）' },
          ],
        },
      }],
    };
  }

  function makeFilmSnapshot() {
    return {
      sources: [{
        id: 'site-a', name: '测试站点', supported: true, isActive: true, adapter: 'T1',
        api: 'https://film.test/api', group: '测试分组',
      }],
      settings: { currentSiteId: 'site-a', scope: 'site' },
      history: [],
      favorites: [],
      limits: { maxSources: 100 },
    };
  }

  function makeFilmDetail() {
    return {
      id: 'video-1',
      siteId: 'site-a',
      siteName: '测试站点',
      name: '测试影片',
      poster: '',
      year: '2026',
      category: '电影',
      remarks: 'HD',
      summary: '用于离线回归测试的影片。',
      adapter: 'T1',
      lines: [
        { name: '线路A', episodes: [{ name: '第1集' }, { name: '第2集' }] },
        { name: '线路B', episodes: [{ name: '第1集' }] },
      ],
    };
  }

  function makeFilmItems() {
    return [{ id: 'video-1', name: '测试影片', poster: '', year: '2026', category: '电影', remarks: 'HD' }];
  }

  window.__installCinemaHarness = async function installCinemaHarness(options = {}) {
    const playlistDelayMs = Number(options.playlistDelayMs) || 0;
    const playlistTotal = Math.max(0, Math.round(Number(options.playlistTotal) || 80));
    const playlistDelaysByTag = options.playlistDelaysByTag && typeof options.playlistDelaysByTag === 'object'
      ? options.playlistDelaysByTag : {};
    const playlistFailPages = new Set(Array.isArray(options.playlistFailPages)
      ? options.playlistFailPages.map((value) => Number(value)) : []);
    const playlistDuplicateFirst = options.playlistDuplicateFirst === true;
    const playlistPageTwoNewer = options.playlistPageTwoNewer === true;
    const filmPlayDelays = Array.isArray(options.filmPlayDelays)
      ? options.filmPlayDelays.map((value) => Math.max(0, Number(value) || 0))
      : [];
    let filmPlayCursor = 0;
    const wav = silentWavDataUrl(SILENT_SECONDS, 8000);
    const lrc = buildLrc();
    const snapshot = makeSnapshot();
    const filmSnapshot = makeFilmSnapshot();
    if (options.filmFavorites) filmSnapshot.favorites = options.filmFavorites;
    if (options.filmHistory) filmSnapshot.history = options.filmHistory;
    const calls = [];
    const clone = (value) => JSON.parse(JSON.stringify(value));

    const api = {
      state: async () => { calls.push(['state']); return { ok: true, value: clone(snapshot) }; },
      action: async (action) => {
        calls.push(['action', action]);
        if (action.type === 'history.add') {
          snapshot.history = [action.track, ...snapshot.history.filter((item) => item.provider !== action.track.provider || item.id !== action.track.id)].slice(0, 200);
        } else if (action.type === 'favorite.toggle') {
          const index = snapshot.favorites.findIndex((item) => item.provider === action.track.provider && item.id === action.track.id);
          if (index >= 0) snapshot.favorites.splice(index, 1); else snapshot.favorites.unshift(action.track);
        } else if (action.type === 'settings.update') {
          snapshot.settings = { ...snapshot.settings, ...action.settings };
        } else if (action.type === 'track.cover') {
          const fill = (item) => (item.id === action.track.id && item.provider === action.track.provider && !item.cover ? { ...item, cover: action.track.cover } : item);
          snapshot.history = snapshot.history.map(fill);
          snapshot.favorites = snapshot.favorites.map(fill);
        } else if (action.type === 'history.clear') {
          snapshot.history = [];
        }
        return { ok: true, value: clone(snapshot) };
      },
      search: async (input) => {
        calls.push(['search', input]);
        const provider = input.provider || 'kw';
        return { ok: true, value: { tracks: [makeTrack('search', 0, provider), makeTrack('search', 1, provider)], page: input.page ?? 1, hasMore: false, keyword: input.keyword, sourceId: 'demo', provider } };
      },
      playlists: async (input) => {
        calls.push(['playlists', input]);
        if (options.failPlaylistRefresh && calls.filter(([name]) => name === 'playlists').length === 2) {
          return { ok: false, error: { message: '刷新时临时离线' } };
        }
        const provider = input.provider || 'kw';
        if (provider !== 'kw') return { ok: false, error: { message: `平台暂不支持分类歌单：${provider}` } };
        const page = Math.max(1, Math.round(Number(input.page) || 1));
        const tagDelay = playlistDelaysByTag[input.id];
        const delay = tagDelay !== undefined ? Number(tagDelay) || 0 : playlistDelayMs;
        if (delay > 0) await new Promise((done) => setTimeout(done, delay));
        if (playlistFailPages.has(page)) {
          playlistFailPages.delete(page);
          return { ok: false, error: { message: `第 ${page} 页歌单暂时不可用` } };
        }
        return {
          ok: true,
          value: {
            items: makePlaylists(input.id, page, playlistTotal, playlistDuplicateFirst, playlistPageTwoNewer),
            page,
            hasMore: page * 80 < playlistTotal,
            total: playlistTotal,
          },
        };
      },
      playlistTracks: async (input) => {
        calls.push(['playlistTracks', input]);
        const provider = input.provider || 'kw';
        if (provider !== 'kw') return { ok: false, error: { message: `平台暂不支持分类歌单：${provider}` } };
        const tracks = [];
        for (let i = 0; i < 120; i += 1) tracks.push(makeTrack(input.id, i, provider));
        if (options.trackTitle) tracks[0].title = options.trackTitle;
        if (options.trackArtist) tracks[0].artist = options.trackArtist;
        if (options.trackCover) tracks[0].cover = options.trackCover;
        return { ok: true, value: { tracks, page: 1, hasMore: false } };
      },
      resolve: async (input) => {
        calls.push(['resolve', input]);
        return { ok: true, value: { url: wav, quality: '128k', proxied: true, provider: input.track?.provider || 'kw' } };
      },
      lyric: async (input) => {
        calls.push(['lyric', input]);
        return { ok: true, value: { lyric: lrc } };
      },
      exportSources: async () => ({ ok: true, value: { format: 'audiocinema-music-backup', version: 1, sources: [] } }),
      filmState: async () => { calls.push(['filmState']); return { ok: true, value: clone(filmSnapshot) }; },
      filmAction: async (action) => {
        calls.push(['filmAction', action]);
        if (action.type === 'history.add') {
          const item = action.item;
          const index = filmSnapshot.history.findIndex((entry) => entry.siteId === item.siteId && entry.videoId === item.videoId);
          if (index >= 0) filmSnapshot.history.splice(index, 1, item);
          else filmSnapshot.history.unshift(item);
        } else if (action.type === 'favorite.toggle') {
          const item = action.item;
          const index = filmSnapshot.favorites.findIndex((entry) => entry.siteId === item.siteId && entry.videoId === item.videoId);
          if (index >= 0) filmSnapshot.favorites.splice(index, 1); else filmSnapshot.favorites.unshift(item);
        } else if (action.type === 'history.clear') {
          filmSnapshot.history = [];
        } else if (action.type === 'history.remove') {
          filmSnapshot.history = filmSnapshot.history.filter(item => item.id !== action.id);
        } else if (action.type === 'settings.update') {
          filmSnapshot.settings = { ...filmSnapshot.settings, ...action.settings };
        }
        return { ok: true, value: { state: clone(filmSnapshot), info: '' } };
      },
      filmExportSites: async () => ({ ok: true, value: { sites: clone(filmSnapshot.sources) } }),
      filmSearch: async (input) => {
        calls.push(['filmSearch', input]);
        if (options.holdSiteSearch && input.scope === 'site') {
          await new Promise((resolve) => { window.__releaseFilmSearch = resolve; });
        }
        return { ok: true, value: {
          keyword: input.keyword, scope: input.scope, total: 1, page: input.page || 1, hasMore: false,
          groups: [
            { siteId: 'site-a', siteName: '测试站点', ok: true, hasMore: false, page: 1, items: makeFilmItems() },
            ...(input.scope === 'all' ? [
              { siteId: 'site-b', ok: false, error: '无效 JSON', items: [] },
              { siteId: 'site-c', ok: true, items: [] },
            ] : []),
          ],
        } };
      },
      filmHome: async input => {
        calls.push(['filmHome', input]);
        return {
          ok: true,
          value: {
            siteId: 'site-a', siteName: '测试站点',
            categories: [{ id: '1', name: '电影', parent: '0' }],
            items: makeFilmItems(), page: 1, hasMore: false, total: 1,
          },
        };
      },
      filmBrowse: async input => {
        calls.push(['filmBrowse', input]);
        return {
          ok: true,
          value: { siteId: 'site-a', siteName: '测试站点', items: makeFilmItems(), page: 1, hasMore: false, total: 1 },
        };
      },
      filmDetail: async input => {
        calls.push(['filmDetail', input]);
        return { ok: true, value: { ...makeFilmDetail(), ...options.filmDetail } };
      },
      filmPlay: async (input) => {
        const delay = filmPlayDelays[filmPlayCursor] || 0;
        filmPlayCursor += 1;
        if (delay > 0) await new Promise((done) => setTimeout(done, delay));
        const detail = makeFilmDetail();
        const line = detail.lines[input.lineIndex] || detail.lines[0];
        const episode = line.episodes[input.episodeIndex] || line.episodes[0];
        calls.push(['filmPlay', input]);
        return {
          ok: true,
          value: {
            url: wav, kind: 'mp4',
            lineName: line.name, episodeName: episode.name,
          },
        };
      },
    };

    // 模拟客户端的 cinema remote：每个方法都返回 {ok:true,value}，与宿主 codec 一致。
    const remote = { $mount: async () => {}, cinema: api };
    const registered = {};
    const cleanups = [];
    const hostState = { activePanelId: 'audio-cinema' };
    let mainRoot = null;
    let overlayRoot = null;
    let mainContainer = null;
    let overlayContainer = null;

    const scope = {
      remote,
      effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup); },
      layout: { selectPanel() {} },
      slots: {
        inject(_name, fn) { fn(); },
        register(meta, component) {
          if (meta.name === 'main') registered.main = component;
          else if (meta.name === 'shell.overlay' && meta.id === 'audio-cinema') registered.floating = component;
          else if (meta.name === 'shell.overlay' && meta.id === 'audio-cinema-lyrics') registered.lyrics = component;
          else if (meta.name === 'sidebar.panellist') registered.icon = component;
          return () => {};
        },
      },
    };

    const descriptor = window.__descriptor;
    if (!descriptor) throw new Error('client.js 尚未加载');
    const exports = descriptor.factory((name) => {
      if (name === 'react') return window.React;
      throw new Error('unexpected host module: ' + name);
    });
    await exports.apply({ remote, inject(_deps, callback) { callback(scope); } });

    mainContainer = document.createElement('div');
    mainContainer.id = 'harness-main';
    mainContainer.style.cssText = 'position:fixed;inset:0;display:flex;';
    document.body.append(mainContainer);
    overlayContainer = document.createElement('div');
    overlayContainer.id = 'harness-overlay';
    document.body.append(overlayContainer);

    function mountMain() {
      if (mainRoot) return;
      mainRoot = window.ReactDOMClient.createRoot(mainContainer);
      mainRoot.render(window.React.createElement(registered.main));
    }
    function unmountMain() {
      if (!mainRoot) return;
      mainRoot.unmount();
      mainRoot = null;
    }
    function OverlayHost() {
      return window.React.createElement(window.React.Fragment, null,
        window.React.createElement(registered.floating, {
          usePanelInfo: (selector) => selector({ activePanelId: hostState.activePanelId }),
        }),
        window.React.createElement(registered.lyrics));
    }
    function renderOverlays() {
      if (!overlayRoot) overlayRoot = window.ReactDOMClient.createRoot(overlayContainer);
      overlayRoot.render(window.React.createElement(OverlayHost));
    }
    function setActivePanel(id) {
      hostState.activePanelId = id;
      renderOverlays();
    }
    function dispose() {
      unmountMain();
      if (overlayRoot) { overlayRoot.unmount(); overlayRoot = null; }
      for (const fn of cleanups) { try { fn(); } catch { /* 忽略测试清理异常 */ } }
    }

    window.__harness = {
      hostState, calls, snapshot, registered,
      mountMain, unmountMain, renderOverlays, setActivePanel, dispose,
      silentDuration: SILENT_SECONDS,
    };
    return true;
  };
})();
