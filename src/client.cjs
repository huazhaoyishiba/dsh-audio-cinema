// 音影院 · Harness 客户端入口。由 scripts/build.mjs 内联进 ModuleLoader 工厂。
const { PACKAGE_ID, INVOCATIONS } = Protocol;
const { createPlayer } = Player;
const { CinemaApp } = UI;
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
      resolve: (input) => unwrap(scope.remote.cinema.resolve(input)),
      lyric: (input) => unwrap(scope.remote.cinema.lyric(input)),
      filmState: () => unwrap(scope.remote.cinema.filmState()),
      filmAction: (input) => unwrap(scope.remote.cinema.filmAction(input)),
      filmSearch: (input) => unwrap(scope.remote.cinema.filmSearch(input)),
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
          try { if (runtime.player) runtime.player.cancelSearch(); } catch { /* 忽略销毁期异常 */ }
          try { audio.pause(); } catch { /* 忽略 */ }
          try { if (runtime.unbind) runtime.unbind(); } catch { /* 忽略 */ }
          try { audio.removeAttribute('src'); audio.load(); } catch { /* 忽略 */ }
          audio.remove();
          runtime.player = null;
          errorListeners.clear();
        },
      };
      try {
        runtime.player = createPlayer({ rpc, audio, storage: safeStorage() });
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

    // 全局浮层：只在离开音影院时出现；用 selectPanel 回到已经注册的主面板，不重建共享播放器。
    function FloatingReturn({ usePanelInfo }) {
      const [, refresh] = React.useReducer((n) => n + 1, 0);
      React.useEffect(() => uiPrefs.subscribe(() => refresh()), []);
      const activePanelId = typeof usePanelInfo === 'function' ? usePanelInfo((info) => info.activePanelId) : PANEL_ID;
      if (!uiPrefs.enabled || activePanelId === PANEL_ID) return null;
      return h('button', {
        type: 'button',
        className: 'audio-cinema-return-widget',
        'data-audio-cinema-return': 'true',
        title: '回到音影院（可在音影院工具栏关闭“悬浮返回”）',
        'aria-label': '回到音影院',
        onClick: () => {
          try { scope.layout.selectPanel(PANEL_ID); } catch { /* 面板尚未注册时保持当前位置 */ }
        },
      },
      h(CinemaIcon, { size: 18 }),
      h('span', { className: 'audio-cinema-return-text' }, '回到音影院'));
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
  });
};
