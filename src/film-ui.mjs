// 影视模块界面（React）：偏 zyfun 的深色影院风格，沿用 film.css 的 af-* 类名。
// 播放请求、HLS 生命周期、线路切换、断点续播与资源释放由 FilmPlayer 控制器集中管理。
import { lifetime, refreshRows } from './session/store.mjs';
import { useScroll } from './session/scroll.mjs';
import * as React from 'react';
import * as Controls from 'controls';
import { createFilmPlayer } from './film-player.mjs';
import { FilmSearchView, mergeFilmSearchResult } from './film-ui/search.mjs';
import { FilmDetailView } from './film-ui/detail.mjs';
import { FilmSourcesManager, shouldAutoOpenSiteImport } from './film-ui/sources.mjs';
import { FilmStage } from './film-ui/stage.mjs';
import { fmtTime as fmtClock } from './media-time.mjs';
import { AfIcon, afErr, fmtDate, Poster, StateBlock, EmptyState, ErrorState } from './film-ui/shared.mjs';
export { shouldAutoOpenSiteImport };

const h = React.createElement;
const SEARCH_SCOPES = [{ id: 'site', name: '当前站点' }, { id: 'all', name: '全部启用站点' }];
const EMPTY_SNAPSHOT = { sources: [], history: [], favorites: [], settings: { scope: 'site', currentSiteId: null }, limits: {} };

export function FilmApp({ rpc, session, Hls, onMusic, version = 'dev', settingsOpen = false, settingsPane = 'settings', onOpenSettings, filmOpen = true, renderSettings }) {
  const saved = session?.read('film:view');
  const [revision, refreshHome] = React.useReducer(n => n + 1, 0);
  const HlsLib = Hls || null;
  const [snapshot, setSnapshotState] = React.useState(saved?.snapshot ?? null);
  const [fatal, setFatal] = React.useState('');
  const [loading, setLoading] = React.useState(!saved?.snapshot);
  const [view, setViewState] = React.useState(saved?.view ?? 'search');
  const [scope, setScope] = React.useState(saved?.scope ?? 'site');
  const [keyword, setKeyword] = React.useState(saved?.keyword ?? '');
  const [keywordInput, setKeywordInput] = React.useState(saved?.keywordInput ?? '');
  const [searching, setSearching] = React.useState(false);
  const [searchingMore, setSearchingMore] = React.useState(false);
  const [searchError, setSearchError] = React.useState('');
  const [searchResult, setSearchResult] = React.useState(saved?.searchResult ?? null);
  const [page, setPage] = React.useState(saved?.page ?? 1);
  const [detail, setDetailState] = React.useState(saved?.detail ?? null);
  const [detailKey, setDetailKey] = React.useState(saved?.detailKey ?? '');
  const [detailSiteId, setDetailSiteId] = React.useState(saved?.detailSiteId ?? '');
  const [detailVideoId, setDetailVideoId] = React.useState(saved?.detailVideoId ?? '');
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState('');
  const [detailLine, setDetailLineState] = React.useState(saved?.detailLine ?? 0);
  const [pendingMusicSwitch, setPendingMusicSwitch] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importBusy, setImportBusy] = React.useState(false);
  const [exportBusy, setExportBusy] = React.useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = React.useState('');
  const [confirmClearHistory, setConfirmClearHistory] = React.useState(false);
  const [busyKey, setBusyKeyState] = React.useState('');
  const [, bumpPlayback] = React.useReducer((n) => n + 1, 0);

  const mountedRef = React.useRef(false);
  const snapshotRef = React.useRef(snapshot);
  const loadSeqRef = React.useRef(0);
  const viewRef = React.useRef(view);
  const returnViewRef = React.useRef(saved?.returnView ?? 'search');
  const detailRef = React.useRef(detail);
  const detailKeyRef = React.useRef(detailKey);
  const busyKeyRef = React.useRef('');
  const importBusyRef = React.useRef(false);
  const searchSeqRef = React.useRef(0);
  const searchingMoreRef = React.useRef(false);
  const confirmTimerRef = React.useRef(null);
  const confirmClearTimerRef = React.useRef(null);
  const videoRef = React.useRef(null);
  const searchInputRef = React.useRef(null);
  const scopeRef = React.useRef(scope);
  const playerRef = React.useRef(null);

  React.useEffect(() => {
    if (!snapshot || !session) return;
    session.save('film:view', {
      snapshot, view: view === 'detail' && !detail ? returnViewRef.current : view,
      returnView: returnViewRef.current, scope, keyword, keywordInput, searchResult, page,
      detail, detailKey, detailSiteId, detailVideoId, detailLine,
    });
  }, [session, snapshot, view, scope, keyword, keywordInput, searchResult, page,
    detail, detailKey, detailSiteId, detailVideoId, detailLine]);

  const currentSnapshot = React.useCallback(() => snapshotRef.current || EMPTY_SNAPSHOT, []);

  const scopeBusyRef = React.useRef(false);
  const resetSearch = React.useCallback(() => {
    searchSeqRef.current += 1;
    searchingMoreRef.current = false;
    setSearching(false);
    setSearchingMore(false);
    setSearchResult(null);
    setSearchError('');
    setKeyword('');
    setPage(1);
  }, []);

  const applySnapshot = React.useCallback((next, replaced = false) => {
    if (!next || !Array.isArray(next.sources)) return;
    const prev = snapshotRef.current;
    if (prev && (replaced || prev.settings?.currentSiteId !== next.settings?.currentSiteId
      || prev.sources.length !== next.sources.length
      || prev.sources.some((site, i) => site.id !== next.sources[i].id || site.isActive !== next.sources[i].isActive || site.createdAt !== next.sources[i].createdAt))) {
      session?.clear('film:');
      resetSearch();
      refreshHome();
      if (viewRef.current === 'detail') { viewRef.current = 'search'; setViewState('search'); }
      detailKeyRef.current = '';
      detailRef.current = null;
      setDetailState(null);
    }
    snapshotRef.current = next;
    if (mountedRef.current) setSnapshotState(next);
  }, [session, resetSearch]);

  const toast = React.useCallback((message, kind = 'ok') => {
    if (message) Controls.message.show(String(message).slice(0, 200), kind);
  }, []);

  const setView = React.useCallback((next) => {
    viewRef.current = next;
    if (mountedRef.current) setViewState(next);
    if (next !== 'sources') {
      if (confirmTimerRef.current) { clearTimeout(confirmTimerRef.current); confirmTimerRef.current = null; }
      if (mountedRef.current) setConfirmRemoveId('');
    }
    if (next !== 'history') {
      if (confirmClearTimerRef.current) { clearTimeout(confirmClearTimerRef.current); confirmClearTimerRef.current = null; }
      if (mountedRef.current) setConfirmClearHistory(false);
    }
  }, []);

  const setDetailLine = React.useCallback((index) => {
    if (mountedRef.current) setDetailLineState(index);
  }, []);

  const filmPlayer = playerRef.current || (playerRef.current = createFilmPlayer({
    rpc,
    Hls: HlsLib,
    getSnapshot: currentSnapshot,
    onSnapshot: (next) => { if (mountedRef.current) applySnapshot(next); },
    toast: (message, kind = 'ok') => toast(message, kind),
    isMounted: () => mountedRef.current,
  }));
  React.useEffect(() => { filmPlayer.setHls(HlsLib); }, [filmPlayer, HlsLib]);
  React.useEffect(() => filmPlayer.subscribe(() => bumpPlayback()), [filmPlayer]);
  const { playing, stageOpen, hlsLevel } = filmPlayer.getState();

  const setBusyKey = React.useCallback((key) => {
    busyKeyRef.current = key;
    if (mountedRef.current) setBusyKeyState(key);
  }, []);

  // 首次导入也会返回完整配置，不能让较晚返回的初始读取覆盖它。
  const acceptSettings = React.useCallback((snap, replaced = false) => {
    if (!Array.isArray(snap?.sources)) throw new Error('影视站点配置无效，请重试。');
    loadSeqRef.current += 1;
    applySnapshot(snap, replaced);
    scopeRef.current = snap.settings?.scope === 'all' ? 'all' : 'site';
    setScope(scopeRef.current);
    setFatal('');
    setLoading(false);
  }, [applySnapshot]);

  const loadState = React.useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const snap = await rpc.filmState();
      if (mountedRef.current && seq === loadSeqRef.current) acceptSettings(snap);
    } catch (error) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      if (!snapshotRef.current) setFatal(afErr(error));
      setLoading(false);
    }
  }, [rpc, acceptSettings]);

  const retryLoad = () => {
    setFatal('');
    setLoading(true);
    loadState();
  };

  const act = React.useCallback(async (input, opts = {}) => {
    if (opts.busyKey && busyKeyRef.current) return false;
    if (opts.busyKey) setBusyKey(opts.busyKey);
    try {
      const result = await rpc.filmAction(input);
      if (!mountedRef.current) return true;
      if (snapshotRef.current) loadSeqRef.current += 1;
      applySnapshot(result.state);
      if (result.info && !opts.silent) toast(result.info);
      return true;
    } catch (error) {
      if (opts.rethrow) throw error;
      if (mountedRef.current) toast(afErr(error), 'error');
      return false;
    } finally {
      if (opts.busyKey) setBusyKey('');
    }
  }, [rpc, applySnapshot, toast, setBusyKey]);

  const changeScope = React.useCallback(async (next) => {
    const value = next === 'all' ? 'all' : 'site';
    if (value === scopeRef.current) return true;
    if (scopeBusyRef.current) return false;
    scopeBusyRef.current = true;
    resetSearch();
    const previous = scopeRef.current;
    scopeRef.current = value;
    if (mountedRef.current) setScope(value);
    const ok = await act({ type: 'settings.update', settings: { scope: value } }, { silent: true });
    scopeBusyRef.current = false;
    if (!ok && mountedRef.current) {
      resetSearch();
      scopeRef.current = previous;
      if (mountedRef.current) setScope(previous);
    }
    return ok;
  }, [act, resetSearch]);

  // ── 播放控制（播放请求、HLS、续播和资源生命周期由 FilmPlayer 管理）────────────
  const playEpisode = React.useCallback((lineIndex, episodeIndex) => {
    const detailNow = detailRef.current || filmPlayer.getState().playing?.detail;
    return filmPlayer.playEpisode(lineIndex, episodeIndex, detailNow);
  }, [filmPlayer]);

  const openDetail = React.useCallback(async (siteId, videoId) => {
    if (viewRef.current !== 'detail') returnViewRef.current = viewRef.current;
    setView('detail');
    const key = `${siteId}|${videoId}`;
    const cacheKey = 'film:detail:' + key;
    const cached = session?.read(cacheKey);
    detailRef.current = cached ?? null;
    setDetailState(detailRef.current);
    detailKeyRef.current = key;
    if (mountedRef.current) { setDetailKey(key); setDetailSiteId(siteId); setDetailVideoId(videoId); }
    const line = currentSnapshot().history.find(entry => entry.siteId === siteId && entry.videoId === videoId)?.lineIndex;
    setDetailLine(cached?.lines?.[line] ? line : 0);
    setDetailLoading(!cached);
    setDetailError('');
    if (cached && session.fresh(cacheKey)) return cached;
    try {
      const got = await rpc.filmDetail({ siteId, videoId });
      if (detailKeyRef.current !== key || !mountedRef.current) return null;
      session?.save(cacheKey, got, lifetime.detail);
      detailRef.current = got;
      setDetailState(got);
      const saved = currentSnapshot().history.find((entry) => entry.siteId === siteId
        && (entry.videoId === String(got.id ?? videoId) || entry.videoId === videoId));
      if (saved && got.lines && got.lines[saved.lineIndex]) setDetailLine(saved.lineIndex);
      return got;
    } catch (error) {
      if (detailKeyRef.current !== key || !mountedRef.current) return null;
      if (cached) return cached;
      setDetailError(afErr(error));
      return null;
    } finally {
      if (detailKeyRef.current === key && mountedRef.current) setDetailLoading(false);
    }
  }, [rpc, setView, setDetailLine, currentSnapshot, session]);

  const goBackFromDetail = () => setView(returnViewRef.current && returnViewRef.current !== 'detail' ? returnViewRef.current : 'search');

  const retryPlayback = React.useCallback(() => {
    const p = filmPlayer.getState().playing;
    if (!p || !p.detail) return;
    const detailNow = p.detail;
    const lineIndex = p.lineIndex;
    const episodeIndex = p.episodeIndex;
    detailRef.current = detailNow;
    if (viewRef.current !== 'detail') {
      detailKeyRef.current = `${detailNow.siteId}|${detailNow.id}`;
      setView('detail');
      if (mountedRef.current) {
        setDetailKey(detailKeyRef.current);
        setDetailSiteId(detailNow.siteId);
        setDetailVideoId(detailNow.id);
        setDetailState(detailNow);
        setDetailLoading(false);
        setDetailError('');
      }
    } else if (mountedRef.current) {
      setDetailState(detailNow);
    }
    setDetailLine(lineIndex);
    filmPlayer.playEpisode(lineIndex, episodeIndex, detailNow);
  }, [filmPlayer, setView, setDetailLine]);

  const openStage = (resume) => {
    const p = filmPlayer.getState().playing;
    if (!p) return;
    filmPlayer.showStage();
    if (p.error && resume) { retryPlayback(); return; }
    if (p.session && !p.loading) filmPlayer.resumePlayback();
  };

  const closeStage = React.useCallback(() => filmPlayer.closeStage(), [filmPlayer]);

  const stopPlayback = () => filmPlayer.stop();

  // 有视频正在播放时切换到音乐：先确认，确认后卸载影视（视频暂停并保存记录）。
  const videoPlayingNow = () => filmPlayer.isPlayingNow();
  const requestMusicSwitch = () => {
    if (videoPlayingNow()) { setPendingMusicSwitch(true); return; }
    if (typeof onMusic === 'function') onMusic();
  };
  const confirmMusicSwitch = () => {
    setPendingMusicSwitch(false);
    if (typeof onMusic === 'function') onMusic();
  };
  const cancelMusicSwitch = () => setPendingMusicSwitch(false);

  // ── 搜索与详情 ─────────────────────────────────────────────
  async function runSearch(nextPage, rawKeyword, opts = {}) {
    const append = !!opts.append;
    if (append && (scope !== scopeRef.current || searching || searchingMoreRef.current)) return;
    const baseKeyword = append ? keyword : (rawKeyword !== undefined ? rawKeyword : keywordInput);
    const nextKeyword = String(baseKeyword ?? '').trim();
    if (!nextKeyword) {
      toast('请输入搜索关键词', 'warn');
      if (searchInputRef.current) searchInputRef.current.focus();
      return;
    }
    if (rawKeyword !== undefined && !opts.silent) setKeywordInput(rawKeyword);
    if (!append) setKeyword(nextKeyword);
    setView('search');
    setSearchError('');
    const silent = !!opts.silent;
    if (append) {
      searchingMoreRef.current = true;
      setSearchingMore(true);
    } else {
      searchingMoreRef.current = false;
      setSearchingMore(false);
      if (!silent) { setSearching(true); setSearchResult(null); }
    }
    const seq = ++searchSeqRef.current;
    try {
      const result = await rpc.filmSearch({ keyword: nextKeyword, scope: scopeRef.current, page: nextPage });
      if (seq !== searchSeqRef.current || !mountedRef.current) return;
      session?.save('film:search', result, lifetime.search);
      if (silent && page > 1) {
        const updates = new Map(result.groups.filter(group => group.ok).map(group => [group.siteId, group.items]));
        setSearchResult(prev => prev && ({ ...prev, groups: prev.groups.map(group => updates.has(group.siteId)
          ? { ...group, items: refreshRows(group.items, updates.get(group.siteId)) } : group) }));
        return;
      }
      setPage(nextPage);
      if (append) setSearchResult((prev) => mergeFilmSearchResult(prev, result, nextPage));
      else setSearchResult(result);
    } catch (error) {
      if (seq !== searchSeqRef.current || !mountedRef.current) return;
      if (append) {
        toast(afErr(error), 'error');
        setSearchResult((prev) => (prev ? {
          ...prev,
          groups: (prev.groups || []).map((group) => ({ ...group, hasMore: false })),
        } : prev));
      } else {
        if (!silent) setSearchError(afErr(error));
      }
    } finally {
      if (append && seq === searchSeqRef.current) {
        searchingMoreRef.current = false;
        if (mountedRef.current) setSearchingMore(false);
      }
      if (seq === searchSeqRef.current && mountedRef.current) setSearching(false);
    }
  }

  const toggleFavorite = (detailNow) => act({
    type: 'favorite.toggle',
    item: {
      siteId: detailNow.siteId, videoId: detailNow.id, title: detailNow.name,
      poster: detailNow.poster, year: detailNow.year, category: detailNow.category,
    },
  }, { busyKey: 'favorite' });

  const resumeHistoryItem = async (item) => {
    const got = await openDetail(item.siteId, item.videoId);
    if (!got) return;
    const line = got.lines && got.lines[item.lineIndex];
    const episode = line && line.episodes && line.episodes[item.episodeIndex];
    if (!line || !episode) { toast('这条记录的线路或集数已不存在，请重新选择剧集', 'warn'); return; }
    setDetailLine(item.lineIndex);
    playEpisode(item.lineIndex, item.episodeIndex);
  };

  // ── 站点导入与管理 ─────────────────────────────────────────
  async function submitImport(payload) {
    if (importBusyRef.current) return;
    importBusyRef.current = true;
    setImportBusy(true);
    try {
      const result = await rpc.filmAction({ type: 'source.import', input: payload });
      if (!mountedRef.current) return;
      acceptSettings(result.state, true);
      setImportOpen(false);
      if (result.info) toast(result.info);
    } catch (error) {
      const message = afErr(error);
      if (mountedRef.current) toast(message, 'error');
    } finally {
      importBusyRef.current = false;
      if (mountedRef.current) setImportBusy(false);
    }
  }

  async function switchSite(site) {
    if (busyKeyRef.current || !site || !site.id) return false;
    setBusyKey(`cur:${site.id}`);
    const ok = await act({ type: 'settings.update', settings: { currentSiteId: site.id } }, { silent: true });
    if (ok && mountedRef.current && filmOpen) {
      resetSearch();
      setKeywordInput('');
      setView('search');
      toast(`已切换到「${site.name}」，正在加载新首页推荐`);
    }
    setBusyKey('');
    return ok;
  }

  async function switchSiteById(id) {
    const current = snapshotRef.current || EMPTY_SNAPSHOT;
    const site = (current.sources || []).find((item) => item.id === id);
    if (!site || !site.supported || !site.isActive) return false;
    return switchSite(site);
  }

  async function toggleSite(site) {
    if (busyKeyRef.current) return;
    setBusyKey(`tog:${site.id}`);
    await act({ type: 'source.toggle', id: site.id, enabled: !site.isActive });
    setBusyKey('');
  }

  async function removeSite(site) {
    const confirming = confirmRemoveId === site.id;
    if (!confirming) {
      if (mountedRef.current) setConfirmRemoveId(site.id);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        confirmTimerRef.current = null;
        if (mountedRef.current) setConfirmRemoveId((prev) => prev === site.id ? '' : prev);
      }, 4000);
      return;
    }
    if (mountedRef.current) setConfirmRemoveId('');
    if (confirmTimerRef.current) { clearTimeout(confirmTimerRef.current); confirmTimerRef.current = null; }
    if (busyKeyRef.current) return;
    setBusyKey(`rm:${site.id}`);
    await act({ type: 'source.remove', id: site.id });
    setBusyKey('');
  }

  async function clearHistory() {
    if (!confirmClearHistory) {
      if (mountedRef.current) setConfirmClearHistory(true);
      if (confirmClearTimerRef.current) clearTimeout(confirmClearTimerRef.current);
      confirmClearTimerRef.current = setTimeout(() => {
        confirmClearTimerRef.current = null;
        if (mountedRef.current) setConfirmClearHistory(false);
      }, 4000);
      return;
    }
    if (mountedRef.current) setConfirmClearHistory(false);
    if (confirmClearTimerRef.current) { clearTimeout(confirmClearTimerRef.current); confirmClearTimerRef.current = null; }
    await act({ type: 'history.clear' });
  }

  // 视频事件、HLS 生命周期、断点续播与进度保存由 FilmPlayer 统一绑定和处理。
  React.useEffect(() => {
    mountedRef.current = true;
    loadState();
    return () => {
      filmPlayer.dispose();
      mountedRef.current = false;
      searchSeqRef.current += 1;
      if (confirmTimerRef.current) { clearTimeout(confirmTimerRef.current); confirmTimerRef.current = null; }
      if (confirmClearTimerRef.current) { clearTimeout(confirmClearTimerRef.current); confirmClearTimerRef.current = null; }
    };
  }, [loadState, filmPlayer]);

  React.useEffect(() => {
    const v = videoRef.current;
    if (!v) return undefined;
    filmPlayer.attachVideo(v);
    return () => filmPlayer.attachVideo(null);
  }, [filmPlayer, filmOpen]);

  React.useEffect(() => {
    if (!filmOpen || !session || searching || searchingMore) return;
    if (view === 'detail' && detail && !session.fresh('film:detail:' + detailKey)) {
      openDetail(detailSiteId, detailVideoId);
    } else if (view === 'search' && searchResult && !session.fresh('film:search')) {
      runSearch(1, keyword, { silent: true });
    }
  }, [filmOpen, view]);

  // ── 渲染 ───────────────────────────────────────────────────
  const snap = snapshot || EMPTY_SNAPSHOT;
  const currentSite = snap.sources.find((site) => site.id === (snap.settings && snap.settings.currentSiteId))
    || snap.sources.find((site) => site.isActive && site.supported) || null;
  const importPane = h(Controls.SourceImport, {
    Icon: AfIcon, film: true, busy: importBusy, onSubmit: submitImport,
  });
  const canExportSites = !!snapshot && snap.sources.length > 0 && !loading && !fatal
    && typeof rpc.filmExportSites === 'function';
  async function exportSites() {
    if (exportBusy || !canExportSites) return;
    setExportBusy(true);
    try {
      const backup = await rpc.filmExportSites();
      Controls.downloadJsonFile(backup, Controls.exportFilename('sites'));
      toast(`已导出 ${Array.isArray(backup.sites) ? backup.sites.length : 0} 个站点，可通过「导入站点」恢复。`);
    } catch (error) {
      toast(`导出失败：${afErr(error)}`, 'error');
    } finally {
      setExportBusy(false);
    }
  }

  function renderFavorites() {
    const favorites = snap.favorites || [];
    if (!favorites.length) {
      return h(EmptyState, { icon: 'heart', title: '还没有收藏影片', text: '在影片详情页点一下「收藏」，喜欢的影片就会出现在这里，下次打开就能直接找到。', actions: [
        { label: '去搜索影片', icon: 'search', onClick: () => setView('search') },
      ] });
    }
    return h('div', { className: 'af-favs' },
      h('div', { className: 'af-result-head' }, h('div', { className: 'af-result-summary' }, h('strong', null, '我的收藏'), ` 共 ${favorites.length} 部影片`)),
      h('div', { className: 'af-grid is-favorites' }, favorites.map((item) => h('div', { key: `${item.siteId}:${item.videoId}:${item.updatedAt || ''}`, className: 'af-fav-item' },
        h('button', { className: 'af-card', type: 'button', title: item.title, onClick: () => openDetail(item.siteId, item.videoId) },
          h(Poster, { url: item.poster }),
          h('span', { className: 'af-card-title' }, item.title),
          h('span', { className: 'af-card-meta' }, [item.year, item.category, item.siteName].filter(Boolean).join(' · ') || '影片')),
        h('button', { className: 'af-card-remove', type: 'button', title: '取消收藏', 'aria-label': `取消收藏 ${item.title}`, onClick: (event) => {
          event.stopPropagation(); event.preventDefault(); act({ type: 'favorite.remove', siteId: item.siteId, videoId: item.videoId });
        } }, h(AfIcon, { name: 'heartFilled', size: 15 }))))));
  }

  function renderHistory() {
    const history = snap.history || [];
    if (!history.length) {
      return h(EmptyState, { icon: 'history', title: '还没有观看记录', text: '看过的影片会带着进度保存在这里，随时可以接着上次的位置继续看。', actions: [
        { label: '去搜索影片', icon: 'search', onClick: () => setView('search') },
      ] });
    }
    const clearBtn = h('button', { className: `af-btn ${confirmClearHistory ? 'is-danger' : 'is-ghost'} is-sm`, type: 'button', onClick: clearHistory },
      h(AfIcon, { name: 'trash', size: 14 }), h('span', null, confirmClearHistory ? '再点一次确认清空' : '清空历史'));
    return h('div', { className: 'af-history-wrap' },
      h('div', { className: 'af-result-head' },
        h('div', { className: 'af-result-summary' }, h('strong', null, '观看历史'), ` 共 ${history.length} 条记录`), clearBtn),
      h('div', { className: 'af-history' }, history.map((item) => {
        const progress = Number(item.progress) || 0;
        const duration = Number(item.duration) || 0;
        const percent = duration > 0 ? Math.min(100, Math.round((progress / duration) * 100)) : 0;
        const metaText = [item.siteName, item.lineName, item.episodeName].filter(Boolean).join(' · ');
        return h('div', {
          key: item.id || `${item.siteId}:${item.videoId}`, className: 'af-history-row', role: 'button', tabIndex: 0, title: `继续观看 ${item.title}`,
          onClick: () => resumeHistoryItem(item),
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); resumeHistoryItem(item); } },
        },
        h(Poster, { url: item.poster, extra: 'is-thumb' }),
        h('div', { className: 'af-history-main' },
          h('div', { className: 'af-history-title' }, item.title),
          h('div', { className: 'af-history-meta' }, metaText || '未知线路'),
          h('div', { className: 'af-history-progress' },
            h('div', { className: 'af-progress-track' }, h('div', { className: 'af-progress-fill', style: { width: `${percent}%` } })),
            h('span', { className: 'af-history-time' }, duration > 0 ? `${fmtClock(progress)} / ${fmtClock(duration)}` : (progress > 0 ? `看到 ${fmtClock(progress)}` : '未开始')))),
        h('div', { className: 'af-history-side' },
          h('span', { className: 'af-history-date' }, fmtDate(item.updatedAt)),
          h('button', { className: 'af-icon-btn', type: 'button', title: '移除记录', 'aria-label': `移除 ${item.title} 的观看记录`, onClick: (event) => {
            event.stopPropagation(); act({ type: 'history.remove', id: item.id });
          } }, h(AfIcon, { name: 'close', size: 16 }))));
      })));
  }

  const scroll = useScroll(session, 'film:scroll:' + JSON.stringify([currentSite?.id, view,
    view === 'detail' ? detailKey : view === 'search' ? [scope, keyword] : '']), !loading && !searching && !detailLoading);
  const refreshList = () => {
    if (searchResult || searchError) runSearch(1, keyword || keywordInput);
    else { session.clear('film:home:'); refreshHome(); }
  };
  let viewNode;
  if (!filmOpen) {
    viewNode = null;
  } else if (fatal) {
    viewNode = h(ErrorState, { title: '影视数据加载失败', message: fatal, actions: [{ label: '重试', onClick: retryLoad }] });
  } else if (loading) {
    viewNode = h(StateBlock, { kind: 'loading', text: '正在加载影视数据…' });
  } else if (!snap.sources.length && view === 'search') {
    // 空站点的导入引导在打开设置时收起，管理只在设置面板内展示。
    viewNode = settingsOpen ? null : importPane;
  } else if (view === 'favorites') {
    viewNode = renderFavorites();
  } else if (view === 'history') {
    viewNode = renderHistory();
  } else if (view === 'detail') {
    viewNode = h(FilmDetailView, {
      detail,
      loading: detailLoading,
      error: detailError,
      favorite: !!(detail && snap.favorites.some((entry) => entry.siteId === detail.siteId && entry.videoId === detail.id)),
      busyKey,
      detailLine,
      playing,
      onRetry: () => openDetail(detailSiteId, detailVideoId),
      onBack: goBackFromDetail,
      onToggleFavorite: toggleFavorite,
      onPlay: playEpisode,
      onSetLine: setDetailLine,
    });
  } else {
    viewNode = h(FilmSearchView, {
      key: revision, session,
      snap, searching, keyword, searchError, searchResult, page, searchingMore,
      rpc, currentSite, onOpenSettings, onRunSearch: runSearch, onOpenDetail: openDetail,
    });
  }

  const stageVisible = stageOpen && !!playing;
  const nowShow = !!playing && !stageOpen;
  const homeVisible = view === 'search' && !searching && !searchError && !searchResult
    && !loading && !fatal && snap.sources.some((site) => site.supported);

  const nowText = playing
    ? `${playing.error ? '播放失败 · ' : playing.loading ? '正在加载 · ' : '正在播放 · '}${(playing.detail && playing.detail.name) || ''}${playing.episodeName ? ` · ${playing.episodeName}` : ''}`
    : '';
  React.useEffect(() => {
    if (settingsOpen && settingsPane === 'sites') {
      // 空配置、配置仍在读取或读取失败时，没有可管理的默认站点，直接展开导入表单。
      // 只在进入站点管理时判断一次；后续快照到达或用户手动收起，都不会强行重开。
      if (shouldAutoOpenSiteImport(snapshotRef.current)) {
        setImportOpen(true);
      }
      return;
    }
    setImportOpen(false);
    setConfirmRemoveId('');
  }, [settingsOpen, settingsPane]);

  // 音乐页只读取站点配置并提供操作，不挂载影视首页或视频元素。
  const settings = settingsOpen && renderSettings ? renderSettings({
    snapshot, fatal, retryLoad, changeScope, switchSiteById,
    showImport: () => setImportOpen(true),
    manager: settingsPane === 'sites' ? FilmSourcesManager({
      snap, snapshot, currentSite, confirmRemoveId, busyKey, importOpen, importBusy,
      exportBusy, canExportSites, importPane,
      onToggleImport: setImportOpen, onExport: exportSites,
      onSwitchSite: switchSite, onToggleSite: toggleSite, onRemoveSite: removeSite,
    }) : null,
  }) : null;

  const film = filmOpen && h('div', { className: 'af-root', 'data-view': view, 'data-version': version || 'dev' },
    h('section', { className: 'ac-main af-main' },
      h(Controls.Toolbar, {
        Icon: AfIcon, film: true, view, onRefresh: session && view === 'search' && currentSite ? refreshList : null, onView: setView, onSwitch: requestMusicSwitch, settingsOpen, onOpenSettings,
        sourceName: currentSite?.name, query: keywordInput, onQuery: value => {
          setKeywordInput(value);
          if (!value && view === 'search') resetSearch();
        }, searching,
        inputRef: searchInputRef, onSearch: () => runSearch(1),
        scopes: SEARCH_SCOPES, scope, onScope: changeScope,
      }),
      h('div', { ...scroll, className: `af-view${homeVisible ? ' is-home' : ''}` }, viewNode),
      h('div', { className: 'af-nowbar', hidden: !nowShow },
        h('span', { className: 'af-nowbar-dot' }),
        h('span', { className: 'af-nowbar-text' }, nowText),
        h('button', { className: 'af-btn is-primary is-sm', type: 'button', onClick: () => openStage(true) }, h(AfIcon, { name: 'play', size: 14 }), h('span', null, '继续观看')),
        h('button', { className: 'af-icon-btn', type: 'button', title: '停止播放', 'aria-label': '停止播放', onClick: stopPlayback }, h(AfIcon, { name: 'stop', size: 16 })))),
    h(FilmStage, { filmPlayer, playing, stageVisible, hlsLevel, videoRef, pendingMusicSwitch, closeStage, retryPlayback, requestMusicSwitch, confirmMusicSwitch, cancelMusicSwitch }),
    );
  return h(React.Fragment, null,
    filmOpen ? h('div', { className: 'ac-film-host' }, film) : null,
    settings);
}
