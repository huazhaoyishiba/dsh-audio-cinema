// 音乐界面根组件：MusicShell 负责导航与视图切换，CinemaApp 负责影视懒挂载与共用设置。
import { useScroll } from './session/scroll.mjs';
import * as React from 'react';
import { FilmApp } from './film-ui.mjs';
import * as Controls from 'controls';
import { Icon, TrackCover, usePlayerTick } from './music-ui/shared.mjs';
import { SearchView, FavoritesView, HistoryView, QueuePanel, MusicImport, ImportModal } from './music-ui/views.mjs';
import { PlayBar, LyricsOverlay } from './music-ui/playbar.mjs';
import { SettingsPanel } from './music-ui/settings.mjs';

const h = React.createElement;

function MusicShell({ player, rpc, session, onOpenFilm, settingsOpen, onOpenSettings }) {
  const state = usePlayerTick(player);
  const snapshot = state.snapshot;
  const active = snapshot?.sources.find((item) => item.id === snapshot.activeSourceId);
  const providers = active?.providers ?? [];
  const view = state.view === 'sources' ? 'search' : state.view;
  const [revision, refresh] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => { if (view === 'search') player.refreshSearch(); }, [view, player]);
  const scroll = useScroll(session, 'music:' + JSON.stringify([active?.id, state.provider, view, state.resultKeyword]), !!snapshot && (!state.searching || state.result.length > 0));
  const refreshList = () => {
    if (view !== 'search' || !active) return player.refreshLibrary();
    if (state.keyword.trim()) player.search();
    else { session.clear('music:list:'); refresh(); }
  };
  let viewNode;
  if (view === 'favorites') viewNode = h(FavoritesView, { player });
  else if (view === 'history') viewNode = h(HistoryView, { player });
  // 没有音源时，导入引导是搜索页的空态；打开设置后收起，避免管理面板背后残留另一份导入表单。
  else if (snapshot && !snapshot.sources.length) viewNode = settingsOpen ? null : h(MusicImport, { player });
  else viewNode = h(SearchView, { key: revision, player, rpc, session });
  return h(React.Fragment, null,
    h('section', { className: 'ac-main', hidden: state.lyricsOpen },
      h(Controls.Toolbar, {
        Icon, view, onRefresh: refreshList, onView: player.setView, onSwitch: onOpenFilm, settingsOpen, onOpenSettings,
        sourceName: active?.name, query: state.keyword, searching: state.searching,
        onQuery: (value, meta = {}) => {
          if (String(value ?? '').trim()) player.setView('search');
          player.setKeyword(value, { autoSearch: !meta.composing });
        },
        onSearch: () => { player.setView('search'); player.search(); },
        scopes: providers, scope: state.provider, onScope: player.setProvider,
      }),
      h('main', { className: 'ac-view', 'data-view': view, ...scroll }, viewNode),
      !state.lyricsOpen && h(PlayBar, { player })),
    state.lyricsOpen && h(LyricsOverlay, { player }),
    h(QueuePanel, { player }),
    !settingsOpen && snapshot && snapshot.sources.length ? h(ImportModal, { player }) : null,
  );
}

/** 歌单/影视共用的根组件：影视懒挂载，切过去时暂停音乐；回到音乐时影视组件卸载并清理播放器。 */
function CinemaApp({ player, rpc, Hls, version = 'dev', prefs, session }) {
  usePlayerTick(player);
  const [filmOpen, setFilmOpen] = React.useState(session?.pref('surface') === 'film' && player.state.status !== 'playing');
  React.useEffect(() => { session?.remember('surface', filmOpen ? 'film' : 'music'); }, [filmOpen, session]);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [settingsPane, setSettingsPane] = React.useState('settings');
  const [pendingSwitch, setPendingSwitch] = React.useState(false);
  const [, refreshPrefs] = React.useReducer((n) => n + 1, 0);
  const rootRef = React.useRef(null);
  React.useEffect(() => prefs && prefs.subscribe ? prefs.subscribe(() => refreshPrefs()) : undefined, [prefs]);
  React.useEffect(() => {
    if (!filmOpen) return;
    player.setFilmOpen(true);
    return () => player.setFilmOpen(false);
  }, [filmOpen, player]);
  React.useEffect(() => {
    const onKey = (event) => {
      const target = event.target;
      const typing = target && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName) || target.isContentEditable);
      if (event.key === 'Escape') {
        if (settingsOpen) {
          // 在音源/站点/致谢子页按 Esc 先返回设置主菜单，再按一次才关闭。
          if (settingsPane !== 'settings') setSettingsPane('settings');
          else closeSettings();
        }
        else if (filmOpen) return;
        else if (player.state.importOpen && !player.state.importBusy) player.openImport(false);
        else if (player.state.queueOpen) player.toggleQueue(false);
        else if (player.state.lyricsOpen) player.toggleLyrics(false);
        return;
      }
      if (filmOpen || settingsOpen || pendingSwitch) return;
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Space' && (target === document.body || (rootRef.current && rootRef.current.contains(target)))) {
        event.preventDefault();
        player.togglePlay();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [player, filmOpen, settingsOpen, settingsPane, pendingSwitch]);
  const floatingReturnEnabled = prefs ? prefs.enabled : true;
  const onFloatingReturnChange = prefs && prefs.setEnabled ? (value) => prefs.setEnabled(value) : undefined;
  const openSettings = (target = 'settings') => {
    let next = typeof target === 'string' ? target : 'settings';
    if (!['settings', 'credits', 'sources', 'sites'].includes(next)) next = 'settings';
    // 打开设置时收起搜索页上直接展开的导入表单，避免遮罩后残留另一份导入界面。
    if (player.state.importOpen && !player.state.importBusy) player.openImport(false);
    setSettingsPane(next);
    setSettingsOpen(true);
  };
  const closeSettings = () => {
    setSettingsOpen(false);
    setSettingsPane('settings');
    if (player.state.importOpen && !player.state.importBusy) player.openImport(false);
  };
  // 有歌曲正在播放时切换影视：先确认，确认后再暂停音乐并挂载影视。
  const musicPlayingNow = () => {
    const audio = player && player.audio;
    if (audio && typeof audio.paused === 'boolean') return !audio.paused && !audio.ended && !!audio.src;
    return !!player && !!player.state && player.state.status === 'playing';
  };
  const requestOpenFilm = () => {
    if (musicPlayingNow()) { setPendingSwitch(true); return; }
    setFilmOpen(true);
  };
  const confirmSwitchToFilm = () => { setPendingSwitch(false); setFilmOpen(true); };
  const cancelSwitch = () => setPendingSwitch(false);
  const switchingTrack = pendingSwitch && player && typeof player.currentTrack === 'function' ? player.currentTrack() : null;
  const renderSettings = (film) => h(SettingsPanel, {
    onClose: closeSettings, player, rpc, version, floatingReturnEnabled, onFloatingReturnChange,
    pane: settingsPane, onPaneChange: setSettingsPane, film,
  });
  return h('div', { className: 'ac-root', ref: rootRef, 'data-version': version || 'dev', 'data-surface': filmOpen ? 'film' : 'music' },
    h('div', { className: 'ac-shell', tabIndex: -1, hidden: filmOpen }, !filmOpen && h(MusicShell, {
      player, rpc, session, onOpenFilm: requestOpenFilm,
      settingsOpen, onOpenSettings: openSettings,
    })),
    filmOpen || settingsOpen ? h(FilmApp, {
      rpc, Hls, session, version, filmOpen, settingsOpen, settingsPane, renderSettings,
      onOpenSettings: openSettings, onMusic: () => { closeSettings(); setFilmOpen(false); },
    }) : null,
    h(Controls.ConfirmDialog, {
      open: pendingSwitch, title: '切换到影视？', message: '当前歌曲将暂停，回来后可以继续听。',
      media: switchingTrack && {
        name: switchingTrack.title || '当前歌曲', subtitle: switchingTrack.artist,
        artwork: h(TrackCover, { track: switchingTrack }),
      },
      confirmText: '暂停并切换', cancelText: '继续听歌',
      onConfirm: confirmSwitchToFilm, onCancel: cancelSwitch,
    }),
    h(Controls.MessageStack),
  );
}

export { CinemaApp };
