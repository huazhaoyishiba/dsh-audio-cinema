// 音影院 · Harness 客户端入口。由 scripts/build.mjs 内联进 ModuleLoader 工厂。
const { PACKAGE_ID, INVOCATIONS } = Protocol;
const { createPlayer } = Player;
const { CinemaApp } = UI;
const { Spinner } = Controls;
const APP_VERSION = typeof PluginVersion !== 'undefined' ? PluginVersion : 'dev';

const PANEL_ID = 'audio-cinema';
const FLOATING_RETURN_KEY = 'audio-cinema.workspace-return-widget';
// 挂在 body 上的类：音影院面板挂载期间让 DSH 原生侧栏与标题栏跟随绿色主题（样式见 cinema.css 末尾）。
const HOST_THEME_CLASS = 'audio-cinema-host-theme';
const h = React.createElement;

module.exports.inject = ['slots', 'layout', 'remote'];
module.exports.apply = async function apply(ctx) {
  // $mount 后才会出现 remote.cinema 命名空间，因此在注入回调里再挂载依赖。
  await ctx.remote.$mount({ package: PACKAGE_ID, descriptors: INVOCATIONS });
  ctx.inject(['slots', 'layout', 'remote', 'remote.cinema'], (scope) => {
    const unwrap = async (promise) => {
      const result = await promise;
      if (!result || result.ok !== true) throw new Error(result?.error?.message ?? '音影院服务未响应，请检查 Harness 日志');
      return result.value;
    };
    const rpc = {
      state: () => unwrap(scope.remote.cinema.state()),
      action: (input) => unwrap(scope.remote.cinema.action(input)),
      search: (input) => unwrap(scope.remote.cinema.search(input)),
      playlists: (input) => unwrap(scope.remote.cinema.playlists(input)),
      playlistTracks: (input) => unwrap(scope.remote.cinema.playlistTracks(input)),
      resolve: (input) => unwrap(scope.remote.cinema.resolve(input)),
      lyric: (input) => unwrap(scope.remote.cinema.lyric(input)),
      exportSources: () => unwrap(scope.remote.cinema.exportSources()),
      filmState: () => unwrap(scope.remote.cinema.filmState()),
      filmAction: (input) => unwrap(scope.remote.cinema.filmAction(input)),
      filmExportSites: () => unwrap(scope.remote.cinema.filmExportSites()),
      filmSearch: (input) => unwrap(scope.remote.cinema.filmSearch(input)),
      filmHome: () => unwrap(scope.remote.cinema.filmHome()),
      filmBrowse: (input) => unwrap(scope.remote.cinema.filmBrowse(input)),
      filmDetail: (input) => unwrap(scope.remote.cinema.filmDetail(input)),
      filmPlay: (input) => unwrap(scope.remote.cinema.filmPlay(input)),
    };

    function safeStorage() {
      try {
        const storage = window.localStorage;
        const probe = '__audiocinema_probe__';
        storage.setItem(probe, '1');
        storage.removeItem(probe);
        return storage;
      } catch { return null; }
    }

    /** 界面偏好由插件作用域持有，切换面板后保持不变；localStorage 只负责跨刷新记住开关。 */
    function createUiPrefs() {
      let enabled = true;
      try {
        const stored = safeStorage()?.getItem(FLOATING_RETURN_KEY);
        if (stored === '0') enabled = false;
        if (stored === '1') enabled = true;
      } catch { /* 隐私模式或存储受限时使用内存状态 */ }
      const listeners = new Set();
      return {
        get enabled() { return enabled; },
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        setEnabled(next) {
          const value = !!next;
          if (value === enabled) return;
          enabled = value;
          try { safeStorage()?.setItem(FLOATING_RETURN_KEY, enabled ? '1' : '0'); } catch { /* 存储失败不影响本次切换 */ }
          for (const fn of [...listeners]) { try { fn(); } catch { /* 单个订阅异常不影响其他界面 */ } }
        },
      };
    }

    /**
     * 播放器属于插件作用域，不属于音影院面板：
     * main slot 是 keyed slot，切到工作区会卸载 CinemaPanel；若把 audio 的生命周期放在 React effect 里，
     * 卸载清理会 pause + remove，导致切走后音乐中断。这里只创建一次，面板重新挂载时复用同一实例和播放进度，
     * 只有插件作用域销毁时才停止并移除 audio。
     */
    function createSharedPlayer() {
      const audio = document.createElement('audio');
      audio.preload = 'auto';
      audio.setAttribute('aria-label', '音影院播放器');
      audio.style.display = 'none';
      document.body.append(audio);
      const errorListeners = new Set();
      const runtime = {
        audio,
        player: null,
        fatal: '',
        unbind: null,
        disposed: false,
        subscribeError(fn) { errorListeners.add(fn); return () => errorListeners.delete(fn); },
        setFatal(message) {
          if (runtime.disposed) return;
          runtime.fatal = message;
          for (const fn of [...errorListeners]) { try { fn(); } catch { /* 界面异常不影响播放器 */ } }
        },
        dispose() {
          if (runtime.disposed) return;
          runtime.disposed = true;
          try { if (runtime.player) { runtime.player.cancelSearch(); runtime.player.pause(); } } catch { /* 忽略销毁期异常 */ }
          try { audio.pause(); } catch { /* 忽略 */ }
          try { if (runtime.unbind) runtime.unbind(); } catch { /* 忽略 */ }
          try { audio.removeAttribute('src'); audio.load(); } catch { /* 忽略 */ }
          audio.remove();
          runtime.player = null;
          errorListeners.clear();
        },
      };
      try {
        runtime.player = createPlayer({
          rpc, audio, storage: safeStorage(),
          onToast: ({ text, kind, group }) => Controls.message.show(text, kind, { group }),
        });
        runtime.unbind = runtime.player.bind();
        runtime.player.init().catch((error) => {
          runtime.setFatal(error && error.message ? error.message : String(error));
        });
      } catch (error) {
        runtime.setFatal(error && error.message ? error.message : String(error));
      }
      return runtime;
    }

    const sharedPlayer = createSharedPlayer();
    const uiPrefs = createUiPrefs();
    scope.effect(() => () => sharedPlayer.dispose());

    // main 是 keyed slot：只有音影院是当前面板时本组件才挂载。挂载即给宿主外壳换色，卸载即还原；
    // 播放器实例不随面板挂载/卸载，切到工作区后继续后台播放。
    function CinemaPanel() {
      const [, refresh] = React.useReducer((n) => n + 1, 0);
      React.useEffect(() => sharedPlayer.subscribeError(() => refresh()), []);
      React.useEffect(() => {
        document.body.classList.add(HOST_THEME_CLASS);
        return () => { document.body.classList.remove(HOST_THEME_CLASS); };
      }, []);

      return h('div', { style: { position: 'relative', height: '100%', minHeight: 0, width: '100%' } },
        sharedPlayer.player ? h(CinemaApp, {
          player: sharedPlayer.player,
          rpc,
          Hls: typeof HlsLibrary !== 'undefined' ? HlsLibrary : null,
          version: APP_VERSION,
          prefs: uiPrefs,
        }) : null,
        sharedPlayer.fatal
          ? h('div', {
            role: 'alert',
            style: {
              position: 'absolute', left: 24, right: 24, top: 24, padding: '12px 16px', borderRadius: 10,
              background: '#fdf1ef', border: '1px solid #f5d3cc', color: '#bf4b3c', fontSize: 13, zIndex: 100,
            },
          }, `音影院界面加载失败：${sharedPlayer.fatal}`)
          : null);
    }

    function CinemaIcon({ size = 18 }) {
      return React.createElement('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      React.createElement('rect', { x: 3, y: 4.5, width: 18, height: 13.5, rx: 2.5 }),
      React.createElement('path', { d: 'M10 9.2v5.6l4.8-2.8L10 9.2z', fill: 'currentColor', stroke: 'none' }),
      React.createElement('path', { d: 'M7.5 21h9' }),
      React.createElement('path', { d: 'M12 18v3' }));
    }

    // ---------- 工作区悬浮播放器：可拖动、可展开成迷你组件（播放控制 + 进度 + 搜歌 + 队列/结果列表） ----------
    const WIDGET_POS_KEY = 'audio-cinema.workspace-player-position';
    const WIDGET_MARGIN = 8;
    const widgetClamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
    const widgetTime = (seconds) => {
      const total = Math.max(0, Math.floor(Number(seconds) || 0));
      return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    };
    function readWidgetPos() {
      try {
        const raw = JSON.parse(safeStorage()?.getItem(WIDGET_POS_KEY) || 'null');
        if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) return { x: raw.x, y: raw.y };
      } catch { /* 用默认位置 */ }
      return null;
    }
    function WidgetIcon({ name, size = 18 }) {
      const box = {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      };
      const solid = { fill: 'currentColor', stroke: 'none' };
      switch (name) {
        case 'play': return React.createElement('svg', box, React.createElement('path', { d: 'M8 5.2v13.6L19 12 8 5.2z', ...solid }));
        case 'pause': return React.createElement('svg', box,
          React.createElement('rect', { x: 6.4, y: 5.2, width: 4, height: 13.6, rx: 1.2, ...solid }),
          React.createElement('rect', { x: 13.6, y: 5.2, width: 4, height: 13.6, rx: 1.2, ...solid }));
        case 'prev': return React.createElement('svg', box, React.createElement('path', { d: 'M6.2 6v12' }), React.createElement('path', { d: 'M18 6.4v11.2L9.4 12 18 6.4z', ...solid }));
        case 'next': return React.createElement('svg', box, React.createElement('path', { d: 'M17.8 6v12' }), React.createElement('path', { d: 'M6 6.4v11.2L14.6 12 6 6.4z', ...solid }));
        case 'rewind': return React.createElement('svg', box,
          React.createElement('path', { d: 'M11.4 6.4v11.2L4.6 12l6.8-5.6z', ...solid }),
          React.createElement('path', { d: 'M19.8 6.4v11.2L13 12l6.8-5.6z', ...solid }));
        case 'forward': return React.createElement('svg', box,
          React.createElement('path', { d: 'M4.2 6.4v11.2L11 12 4.2 6.4z', ...solid }),
          React.createElement('path', { d: 'M12.6 6.4v11.2L19.4 12l-6.8-5.6z', ...solid }));
        case 'search': return React.createElement('svg', box, React.createElement('circle', { cx: 11, cy: 11, r: 6.2 }), React.createElement('path', { d: 'M15.7 15.7 20 20' }));
        case 'collapse': return React.createElement('svg', box, React.createElement('path', { d: 'M6 9.2l6 6 6-6' }));
        case 'panel': return React.createElement('svg', box, React.createElement('rect', { x: 3.4, y: 4.6, width: 17.2, height: 14.8, rx: 2.6 }), React.createElement('path', { d: 'M10.6 9.2v5.6L15 12l-4.4-2.8z', ...solid }));
        case 'close': return React.createElement('svg', box, React.createElement('path', { d: 'M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6' }));
        case 'lock': return React.createElement('svg', box,
          React.createElement('rect', { x: 5, y: 10.6, width: 14, height: 9.2, rx: 2.2 }),
          React.createElement('path', { d: 'M8.2 10.6V8a3.8 3.8 0 0 1 7.6 0v2.6' }));
        case 'unlock': return React.createElement('svg', box,
          React.createElement('rect', { x: 5, y: 10.6, width: 14, height: 9.2, rx: 2.2 }),
          React.createElement('path', { d: 'M8.2 10.6V8a3.8 3.8 0 0 1 7.3-1.4' }));
        case 'music': return React.createElement('svg', box, React.createElement('path', { d: 'M9.4 17.6V5.6l9.2-1.8v11.8' }), React.createElement('circle', { cx: 6.9, cy: 17.8, r: 2.6, ...solid }), React.createElement('circle', { cx: 16.1, cy: 15.6, r: 2.6, ...solid }));
        default: return null;
      }
    }

    // 全局浮层：只在离开音影院时出现。收起时是一个可拖动的圆形按钮（有封面显示封面，播放时有小圆点）；
    // 点击展开成卡片：继续/暂停、上一首/下一首、拖动进度、搜歌（回车或点搜索）、点击结果或队列条目播放。
    function FloatingReturn({ usePanelInfo }) {
      const player = sharedPlayer.player;
      const [, refresh] = React.useReducer((n) => n + 1, 0);
      React.useEffect(() => uiPrefs.subscribe(() => refresh()), []);
      const activePanelId = typeof usePanelInfo === 'function' ? usePanelInfo((info) => info.activePanelId) : PANEL_ID;
      const visible = uiPrefs.enabled && activePanelId !== PANEL_ID;

      const [expanded, setExpanded] = React.useState(false);
      React.useEffect(() => visible && player
        ? player.subscribe(() => refresh(), { progress: expanded }) : undefined, [player, visible, expanded]);
      const [pos, setPos] = React.useState(() => readWidgetPos() || {
        x: (typeof window !== 'undefined' ? window.innerWidth : 1280) - 24 - 48,
        y: (typeof window !== 'undefined' ? window.innerHeight : 820) - 24 - 48,
      });
      const [query, setQuery] = React.useState('');
      const [resultsMode, setResultsMode] = React.useState(false);
      const [coverFailed, setCoverFailed] = React.useState(false);
      const composingRef = React.useRef(false);
      const rootRef = React.useRef(null);
      const collapsedPosRef = React.useRef(pos);
      const dragRef = React.useRef(null);
      const movedRef = React.useRef(false);
      const suppressClickRef = React.useRef(false);

      const state = player ? player.state : null;
      const track = player ? player.currentTrack() : null;
      const playing = !!state && state.status === 'playing';
      const resolving = !!state && state.status === 'resolving';
      const coverUrl = track && track.cover ? track.cover : '';
      React.useEffect(() => { setCoverFailed(false); }, [coverUrl]);

      // 回到音影院面板或关闭悬浮返回时自动收起（位置保留）。
      React.useEffect(() => {
        if (activePanelId === PANEL_ID || !uiPrefs.enabled) { setExpanded(false); setPos(collapsedPosRef.current); }
      }, [activePanelId]);

      // 展开、收起、窗口缩放后把组件夹回可视区域，避免卡片跑出屏幕。
      React.useEffect(() => {
        if (!visible) return undefined;
        const clampIntoView = () => {
          const el = rootRef.current;
          if (!el) return;
          const width = el.offsetWidth || 48;
          const height = el.offsetHeight || 48;
          setPos((previous) => {
            const x = widgetClamp(previous.x, WIDGET_MARGIN, window.innerWidth - width - WIDGET_MARGIN);
            const y = widgetClamp(previous.y, WIDGET_MARGIN, window.innerHeight - height - WIDGET_MARGIN);
            return x === previous.x && y === previous.y ? previous : { x, y };
          });
        };
        clampIntoView();
        window.addEventListener('resize', clampIntoView);
        return () => window.removeEventListener('resize', clampIntoView);
      }, [visible, expanded]);

      // 展开时按 Esc 收起；不拦截事件，宿主自己的 Esc 逻辑照常。
      React.useEffect(() => {
        if (!visible || !expanded) return undefined;
        const onKey = (event) => {
          if (event.key === 'Escape') { setPos(collapsedPosRef.current); setExpanded(false); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [visible, expanded]);

      if (!visible || !player) return null;

      const savePos = (next) => {
        try { safeStorage()?.setItem(WIDGET_POS_KEY, JSON.stringify(next)); } catch { /* 忽略 */ }
      };

      const startDrag = (event, skipButtons) => {
        if (event.button !== undefined && event.button !== 0) return;
        if (skipButtons && event.target && typeof event.target.closest === 'function' && event.target.closest('button')) return;
        dragRef.current = {
          pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
          originX: pos.x, originY: pos.y, latestX: pos.x, latestY: pos.y,
        };
        movedRef.current = false;
        suppressClickRef.current = false;
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* 忽略 */ }
      };
      const moveDrag = (event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!movedRef.current && Math.abs(dx) + Math.abs(dy) < 4) return;
        movedRef.current = true;
        const el = rootRef.current;
        const width = el ? el.offsetWidth : 48;
        const height = el ? el.offsetHeight : 48;
        const x = widgetClamp(drag.originX + dx, WIDGET_MARGIN, window.innerWidth - width - WIDGET_MARGIN);
        const y = widgetClamp(drag.originY + dy, WIDGET_MARGIN, window.innerHeight - height - WIDGET_MARGIN);
        drag.latestX = x;
        drag.latestY = y;
        setPos({ x, y });
      };
      const endDrag = (event) => {
        const drag = dragRef.current;
        if (!drag) return;
        dragRef.current = null;
        suppressClickRef.current = movedRef.current;
        if (movedRef.current) {
          const next = { x: drag.latestX, y: drag.latestY };
          savePos(next);
          collapsedPosRef.current = next;
        }
        try { event?.currentTarget?.releasePointerCapture?.(drag.pointerId); } catch { /* 忽略 */ }
      };

      const openMain = () => {
        try { scope.layout.selectPanel(PANEL_ID); } catch { /* 面板尚未注册时保持当前位置 */ }
      };
      const submitSearch = () => {
        const keyword = query.trim();
        if (!keyword) { setResultsMode(false); return; }
        setResultsMode(true);
        player.setView('search');
        player.setKeyword(keyword, { autoSearch: false });
        player.search();
      };
      const changeSearch = (value, meta = {}) => {
        setQuery(value);
        if (meta.composing) {
          player.setKeyword(value, { autoSearch: false });
          return;
        }
        if (!value.trim()) {
          setResultsMode(false);
          player.setKeyword('');
          return;
        }
        setResultsMode(true);
        player.setView('search');
        player.setKeyword(value);
      };
      const clearSearch = () => {
        setQuery('');
        setResultsMode(false);
        player.setKeyword('');
      };

      const list = resultsMode ? state.result : state.queue;
      const duration = state.duration || 0;
      const progress = duration > 0 ? Math.round(Math.min(1, state.position / duration) * 1000) : 0;
      const progressFill = `${duration > 0 ? Math.min(100, (state.position / duration) * 100) : 0}%`;
      const cover = coverUrl && !coverFailed
        ? h('img', {
          className: 'acw-cover-img', src: coverUrl, alt: '', draggable: false, decoding: 'async',
          referrerPolicy: 'no-referrer', onError: () => setCoverFailed(true),
        })
        : null;

      const renderRow = (item, index) => {
        const current = !!track && player.keyOf(track) === player.keyOf(item);
        const activate = () => { if (resultsMode) player.playList(state.result, index); else player.playAt(index); };
        return h('div', {
          key: `${player.keyOf(item)}:${index}`, role: 'button', tabIndex: 0,
          className: `acw-row${current ? ' is-current' : ''}`,
          onClick: activate,
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } },
        },
        h('span', { className: 'acw-row-index' }, current
          ? h('span', { className: `acw-eq${playing ? ' is-playing' : ''}`, 'aria-label': '当前歌曲' }, h('i'), h('i'), h('i'))
          : String(index + 1)),
        h('span', { className: 'acw-row-main' },
          h('span', { className: 'acw-row-title', title: item.title }, item.title),
          h('span', { className: 'acw-row-artist' }, item.artist || '未知歌手')),
        current ? h('span', { className: 'acw-row-tag' }, playing ? '播放中' : '当前') : null);
      };

      return h('div', {
        ref: rootRef,
        className: `audio-cinema-float-widget${expanded ? ' is-expanded' : ''}${playing ? ' is-playing' : ''}`,
        style: { left: `${pos.x}px`, top: `${pos.y}px` },
        'data-audio-cinema-return': 'true',
      },
      expanded
        ? h('section', { className: 'acw-card', 'aria-label': '音影院悬浮播放器' },
          h('div', {
            className: 'acw-head', title: '按住这里拖动',
            onPointerDown: (event) => startDrag(event, true),
            onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag,
          },
          h('span', { className: 'acw-avatar' }, cover || h(WidgetIcon, { name: 'music', size: 17 })),
          h('div', { className: 'acw-meta' },
            h('div', { className: 'acw-title', title: track ? track.title : '' }, track ? track.title : '音影院'),
            h('div', { className: 'acw-sub' }, track ? (track.artist || '未知歌手') : '未在播放')),
          playing ? h('span', { className: 'acw-eq is-playing', 'aria-hidden': true }, h('i'), h('i'), h('i')) : null,
          h('button', { type: 'button', className: 'acw-icon-btn', title: '打开音影院', 'aria-label': '打开音影院', onClick: openMain }, h(WidgetIcon, { name: 'panel', size: 17 })),
          h('button', {
            type: 'button', className: 'acw-icon-btn', title: '收起', 'aria-label': '收起',
            onClick: () => { setPos(collapsedPosRef.current); setExpanded(false); },
          }, h(WidgetIcon, { name: 'collapse', size: 17 }))),
        h('div', { className: 'acw-progress-row' },
          h('span', { className: 'acw-time' }, widgetTime(state.position)),
          h('input', {
            className: 'acw-progress', type: 'range', min: 0, max: 1000, step: 1, value: progress,
            disabled: !track || duration <= 0, 'aria-label': '播放进度', style: { '--fill': progressFill },
            onChange: (event) => player.seek((Number(event.target.value) / 1000) * duration),
          }),
          h('span', { className: 'acw-time' }, duration > 0 ? widgetTime(duration) : '--:--')),
        h('div', { className: 'acw-controls' },
          h('button', { type: 'button', className: 'acw-ctl', title: '上一首', 'aria-label': '上一首', disabled: !track, onClick: () => player.prev() }, h(WidgetIcon, { name: 'prev', size: 20 })),
          h('button', {
            type: 'button', className: `acw-ctl acw-ctl-play${resolving ? ' is-loading' : ''}`,
            title: resolving ? '正在解析播放地址…' : playing ? '暂停' : '播放',
            'aria-label': resolving ? '正在解析播放地址…' : playing ? '暂停' : '播放',
            disabled: !track && state.status !== 'playing',
            onClick: () => player.togglePlay(),
          }, resolving ? h(Spinner, { size: 16, color: '#ffffff' }) : h(WidgetIcon, { name: playing ? 'pause' : 'play', size: 19 })),
          h('button', { type: 'button', className: 'acw-ctl', title: '下一首', 'aria-label': '下一首', disabled: !track, onClick: () => player.next() }, h(WidgetIcon, { name: 'next', size: 20 }))),
        state.status === 'error' && state.error ? h('div', { className: 'acw-error', role: 'alert', title: state.error }, state.error) : null,
        h('form', { className: 'acw-search', role: 'search', onSubmit: (event) => { event.preventDefault(); submitSearch(); } },
          h('span', { className: 'acw-search-icon' }, h(WidgetIcon, { name: 'search', size: 15 })),
          h('input', {
            className: 'acw-search-input', type: 'search', placeholder: '输入歌名或歌手，自动搜索…', 'aria-label': '搜索歌曲',
            value: query, autoComplete: 'off', spellCheck: false,
            onChange: (event) => changeSearch(event.target.value, { composing: composingRef.current }),
            onCompositionStart: () => { composingRef.current = true; },
            onCompositionEnd: (event) => { composingRef.current = false; changeSearch(event.target.value); },
          }),
          query ? h('button', { type: 'button', className: 'acw-search-clear', title: '清空搜索', 'aria-label': '清空搜索', onClick: clearSearch }, h(WidgetIcon, { name: 'close', size: 13 })) : null,
          h('button', { type: 'submit', className: 'acw-search-go', disabled: state.searching || !query.trim() }, state.searching ? '搜索中' : '搜索')),
        h('div', { className: 'acw-list-head' },
          h('span', null, resultsMode ? '搜索结果' : '播放队列'),
          h('span', { className: 'acw-list-count' }, `${list.length} 首`)),
        h('div', { className: 'acw-list', role: 'list' },
          resultsMode && state.searching && !list.length
            ? h('div', { className: 'acw-empty' }, '正在搜索…')
            : resultsMode && state.searchError
              ? h('div', { className: 'acw-empty is-error' }, state.searchError)
              : list.length
                ? list.map(renderRow)
                : h('div', { className: 'acw-empty' }, resultsMode ? '没有找到相关歌曲，换个关键词试试' : '队列是空的，搜首歌听听吧')),
        h('div', { className: 'acw-foot' }, '按住顶部拖动 · 位置会记住'))
        : h('button', {
          type: 'button', className: 'acw-float-btn',
          title: '展开音影院悬浮播放器（按住可拖动）', 'aria-label': '展开音影院悬浮播放器', 'aria-expanded': false,
          onPointerDown: (event) => startDrag(event, false), onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag,
          onClick: () => {
            if (suppressClickRef.current) { suppressClickRef.current = false; return; }
            collapsedPosRef.current = pos;
            setExpanded(true);
          },
        }, cover || h(CinemaIcon, { size: 18 }),
        playing ? h('span', { className: 'acw-float-dot', 'aria-hidden': true }) : null));
    }

    // ---------- 悬浮歌词：点亮播放条上的“词”后浮在窗口上层，不打断当前页面（区别于点封面进入的歌词详情页）----------
    // 参照 QQ 音乐桌面歌词：当前句大字高亮、下一句小字预告；悬停出现锁定/关闭按钮；可按住拖动并记住位置。
    const LYRIC_POS_KEY = 'audio-cinema.lyric-float-position';
    const LYRIC_FONT_KEY = 'audio-cinema.lyric-float-font';
    const LYRIC_FONT_MIN = -3;
    const LYRIC_FONT_MAX = 4;
    function readLyricPos() {
      try {
        const raw = JSON.parse(safeStorage()?.getItem(LYRIC_POS_KEY) || 'null');
        if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) return { x: raw.x, y: raw.y };
      } catch { /* 用默认位置 */ }
      return null;
    }
    function readLyricFontStep() {
      try {
        const raw = Number.parseInt(safeStorage()?.getItem(LYRIC_FONT_KEY) || '0', 10);
        if (Number.isFinite(raw)) return Math.max(LYRIC_FONT_MIN, Math.min(LYRIC_FONT_MAX, raw));
      } catch { /* 用默认字号 */ }
      return 0;
    }
    function FloatingLyrics() {
      const player = sharedPlayer.player;
      const [, refresh] = React.useReducer((n) => n + 1, 0);
      const [pos, setPos] = React.useState(() => readLyricPos() || {
        x: Math.max(12, Math.round(((typeof window !== 'undefined' ? window.innerWidth : 1280) - 480) / 2)),
        y: Math.max(12, (typeof window !== 'undefined' ? window.innerHeight : 820) - 170),
      });
      const [fontStep, setFontStep] = React.useState(readLyricFontStep);
      const rootRef = React.useRef(null);
      const dragRef = React.useRef(null);
      const movedRef = React.useRef(false);
      const state = player ? player.state : null;
      const track = player ? player.currentTrack() : null;
      const visible = !!(player && state && state.floatLyrics && track);
      React.useEffect(() => player?.subscribe(() => refresh(), { progress: visible }), [player, visible]);

      // 窗口缩放后把歌词条夹回可视区域。
      React.useEffect(() => {
        if (!visible) return undefined;
        const clampIntoView = () => {
          const el = rootRef.current;
          if (!el) return;
          const width = el.offsetWidth || 320;
          const height = el.offsetHeight || 84;
          setPos((previous) => {
            const x = widgetClamp(previous.x, 8, window.innerWidth - width - 8);
            const y = widgetClamp(previous.y, 8, window.innerHeight - height - 8);
            return x === previous.x && y === previous.y ? previous : { x, y };
          });
        };
        clampIntoView();
        window.addEventListener('resize', clampIntoView);
        return () => window.removeEventListener('resize', clampIntoView);
      }, [visible]);

      if (!visible) return null;

      const savePos = (next) => {
        try { safeStorage()?.setItem(LYRIC_POS_KEY, JSON.stringify(next)); } catch { /* 忽略 */ }
      };
      const changeFontStep = (delta) => {
        const next = Math.max(LYRIC_FONT_MIN, Math.min(LYRIC_FONT_MAX, fontStep + delta));
        if (next === fontStep) return;
        setFontStep(next);
        try { safeStorage()?.setItem(LYRIC_FONT_KEY, String(next)); } catch { /* 忽略 */ }
      };
      const startDrag = (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        if (event.target && typeof event.target.closest === 'function' && event.target.closest('button')) return;
        dragRef.current = {
          pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
          originX: pos.x, originY: pos.y, latestX: pos.x, latestY: pos.y,
        };
        movedRef.current = false;
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* 忽略 */ }
      };
      const moveDrag = (event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!movedRef.current && Math.abs(dx) + Math.abs(dy) < 4) return;
        movedRef.current = true;
        const el = rootRef.current;
        const width = el ? el.offsetWidth : 320;
        const height = el ? el.offsetHeight : 84;
        const x = widgetClamp(drag.originX + dx, 8, window.innerWidth - width - 8);
        const y = widgetClamp(drag.originY + dy, 8, window.innerHeight - height - 8);
        drag.latestX = x;
        drag.latestY = y;
        setPos({ x, y });
      };
      const endDrag = (event) => {
        const drag = dragRef.current;
        if (!drag) return;
        dragRef.current = null;
        if (movedRef.current) savePos({ x: drag.latestX, y: drag.latestY });
        try { event?.currentTarget?.releasePointerCapture?.(drag.pointerId); } catch { /* 忽略 */ }
      };

      const lines = state.lyrics.lines || [];
      const current = state.lyrics.current;
      const playing = state.status === 'playing';
      let primary = '';
      let secondary = '';
      let hint = false;
      if (state.status === 'resolving' || state.lyrics.loading) { primary = '正在加载歌词…'; hint = true; }
      else if (!lines.length) { primary = state.lyrics.error || '暂无歌词'; hint = true; }
      else if (current < 0) { primary = '♪ ' + track.title; secondary = lines[0] ? lines[0].text : ''; }
      else { primary = lines[current] ? lines[current].text : ''; secondary = lines[current + 1] ? lines[current + 1].text : ''; }
      const currentPx = 25 + fontStep * 3;
      const nextPx = Math.max(12, Math.round(currentPx * 0.58 * 10) / 10);

      return h('div', {
        ref: rootRef,
        className: `audio-cinema-lyric-float${playing ? ' is-playing' : ''}`,
        style: { left: `${pos.x}px`, top: `${pos.y}px`, '--aclf-fs': `${currentPx}px`, '--aclf-ns': `${nextPx}px` },
        role: 'region', 'aria-label': `悬浮歌词：${track.title} · ${track.artist || '未知歌手'}`, 'data-audio-cinema-lyrics': 'true',
        onPointerDown: startDrag, onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag,
      },
      // QQ 音乐桌面歌词悬停时的样式：图标工具条居中排在歌词上方，歌词在下方。
      h('div', { className: 'aclf-bar', role: 'toolbar', 'aria-label': '悬浮歌词工具条' },
        h('span', { className: 'aclf-brand', 'aria-hidden': 'true' }, h(WidgetIcon, { name: 'music', size: 13 })),
        h('button', {
          type: 'button', className: 'aclf-tool-btn', title: '上一首', 'aria-label': '上一首',
          onClick: () => player.prev(),
        }, h(WidgetIcon, { name: 'prev', size: 16 })),
        h('button', {
          type: 'button', className: 'aclf-tool-btn', title: playing ? '暂停' : '播放', 'aria-label': playing ? '暂停' : '播放',
          onClick: () => player.togglePlay(),
        }, h(WidgetIcon, { name: playing ? 'pause' : 'play', size: 16 })),
        h('button', {
          type: 'button', className: 'aclf-tool-btn', title: '下一首', 'aria-label': '下一首',
          onClick: () => player.next(),
        }, h(WidgetIcon, { name: 'next', size: 16 })),
        h('span', { className: 'aclf-bar-sep', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button', className: 'aclf-tool-btn', title: '快退 10 秒', 'aria-label': '快退 10 秒', disabled: !(state.duration > 0),
          onClick: () => player.seek(state.position - 10),
        }, h(WidgetIcon, { name: 'rewind', size: 16 })),
        h('button', {
          type: 'button', className: 'aclf-tool-btn', title: '快进 10 秒', 'aria-label': '快进 10 秒', disabled: !(state.duration > 0),
          onClick: () => player.seek(state.position + 10),
        }, h(WidgetIcon, { name: 'forward', size: 16 })),
        h('span', { className: 'aclf-bar-sep', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button', className: 'aclf-tool-btn aclf-fs-btn', title: '缩小歌词字号', 'aria-label': '缩小歌词字号', disabled: fontStep <= LYRIC_FONT_MIN,
          onClick: () => changeFontStep(-1),
        }, 'A-'),
        h('button', {
          type: 'button', className: 'aclf-tool-btn aclf-fs-btn', title: '放大歌词字号', 'aria-label': '放大歌词字号', disabled: fontStep >= LYRIC_FONT_MAX,
          onClick: () => changeFontStep(1),
        }, 'A+'),
        h('span', { className: 'aclf-bar-sep', 'aria-hidden': 'true' }),
        h('button', {
          type: 'button', className: 'aclf-tool-btn', title: '关闭悬浮歌词', 'aria-label': '关闭悬浮歌词',
          onClick: () => player.toggleFloatLyrics(false),
        }, h(WidgetIcon, { name: 'close', size: 15 }))),
      h('div', { className: 'aclf-body' },
        h('div', { className: `aclf-line aclf-current${hint ? ' is-hint' : ''}`, title: primary }, primary),
        h('div', { className: 'aclf-line aclf-next', title: secondary }, secondary)));
    }

    scope.effect(() => {
      const style = document.createElement('style');
      style.dataset.plugin = PACKAGE_ID;
      style.textContent = CINEMA_CSS;
      document.head.append(style);
      return () => style.remove();
    });
    scope.effect(() => {
      const style = document.createElement('style');
      style.dataset.plugin = `${PACKAGE_ID}-film`;
      style.textContent = FILM_CSS;
      document.head.append(style);
      return () => style.remove();
    });

    scope.slots.inject('main', () => scope.slots.register({ name: 'main', key: PANEL_ID }, CinemaPanel));
    scope.slots.inject('sidebar.panellist', () => scope.slots.register({
      name: 'sidebar.panellist', id: PANEL_ID, order: 30, label: '音影院',
    }, CinemaIcon));
    scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay', id: PANEL_ID, order: 1000,
    }, FloatingReturn));
    scope.slots.inject('shell.overlay', () => scope.slots.register({
      name: 'shell.overlay', id: `${PANEL_ID}-lyrics`, order: 1001,
    }, FloatingLyrics));
  });
};
