import * as React from 'react';
import { widgetClamp, WidgetIcon, CinemaIcon } from './shared.mjs';
import { Spinner } from 'controls';
import { Icon, MODE_LABELS, TrackCover, fmtTime } from '../music-ui/shared.mjs';

const h = React.createElement;

export function createFloatingPlayer({ sharedPlayer, uiPrefs, safeStorage, selectPanel, panelId }) {
  // ---------- 工作区悬浮播放器：可拖动、可展开成迷你组件（播放控制 + 进度 + 搜歌 + 队列/结果列表） ----------
  const WIDGET_POS_KEY = 'audio-cinema.workspace-player-position';
  const WIDGET_MARGIN = 8;
  const STYLE_KEY = 'audio-cinema.workspace-player-style';
  const styles = { breeze: '清爽常驻', stack: '队列优先', vista: '封面随听' };
  const styleOrder = Object.keys(styles);
  function readStyle() {
    try {
      const value = safeStorage()?.getItem(STYLE_KEY);
      if (Object.hasOwn(styles, value)) return value;
    } catch { /* 存储不可用时仍可切换 */ }
    return 'breeze';
  }
  function readWidgetPos() {
    try {
      const raw = JSON.parse(safeStorage()?.getItem(WIDGET_POS_KEY) || 'null');
      if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) return { x: raw.x, y: raw.y };
    } catch { /* 用默认位置 */ }
    return null;
  }
  function equalizer(playing) {
    return h('span', { className: `acw-eq${playing ? ' is-playing' : ''}`, 'aria-hidden': true }, h('i'), h('i'), h('i'));
  }

  // 进度变化时不重复生成整份队列和缩略图。
  const SongList = React.memo(function SongList({ player, list, currentKey, playing, resultsMode, thumbnails, message }) {
    const listRef = React.useRef(null);
    React.useEffect(() => {
      const el = listRef.current;
      const row = el.querySelector('.is-current');
      el.scrollTop = !resultsMode && row ? Math.max(0, row.offsetTop - row.offsetHeight) : 0;
    }, [currentKey, resultsMode, list, thumbnails]);
    return h('div', { className: 'acw-list', ref: listRef },
      message ? h('div', { className: 'acw-empty', role: 'status' }, message) :
      list.map((item, index) => {
        const key = player.keyOf(item);
        const current = currentKey === key;
        return h('button', {
          key: `${key}:${index}`, type: 'button', 'aria-current': current || undefined,
          className: `acw-row${current ? ' is-current' : ''}`,
          onClick: () => resultsMode ? player.playList(list, index) : player.playAt(index),
        },
        h('span', { className: 'acw-row-index' },
          thumbnails && h(TrackCover, { track: item, small: true }),
          current ? equalizer(playing) : !thumbnails && String(index + 1).padStart(2, '0')),
        h('span', { className: 'acw-row-main' },
          h('span', { className: 'acw-row-title', title: item.title }, item.title),
          h('span', { className: 'acw-row-artist' }, item.artist || '未知歌手')),
        h('span', { className: 'acw-time' }, item.duration > 0 ? fmtTime(item.duration) : '--:--'));
      }));
  });

  function FloatingReturn({ usePanelInfo }) {
    const player = sharedPlayer.player;
    const [, refresh] = React.useReducer((n) => n + 1, 0);
    React.useEffect(() => uiPrefs.subscribe(() => refresh()), []);
    const activePanelId = typeof usePanelInfo === 'function' ? usePanelInfo((info) => info.activePanelId) : panelId;
    const visible = uiPrefs.enabled && activePanelId !== panelId;

    const [expanded, setExpanded] = React.useState(false);
    React.useEffect(() => visible && player
      ? player.subscribe(() => refresh(), { progress: expanded }) : undefined, [player, visible, expanded]);
    const [pos, setPos] = React.useState(() => readWidgetPos() || {
      x: (typeof window !== 'undefined' ? window.innerWidth : 1280) - 24 - 48,
      y: (typeof window !== 'undefined' ? window.innerHeight : 820) - 24 - 48,
    });
    const [layout, setLayout] = React.useState(readStyle);
    const [finding, setFinding] = React.useState(false);
    const [drawer, setDrawer] = React.useState(false);
    const [compact, setCompact] = React.useState(false);
    const searchRef = React.useRef(null);
    const query = player?.state.keyword ?? '';
    const resultsMode = !!query.trim();
    const stack = layout === 'stack';
    const vista = layout === 'vista';
    const breeze = layout === 'breeze';
    const searchOpen = finding || resultsMode;
    const listOpen = searchOpen || (vista ? drawer : !compact);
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
      if (activePanelId === panelId || !uiPrefs.enabled) { setExpanded(false); setPos(collapsedPosRef.current); }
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
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(clampIntoView) : null;
      if (rootRef.current) observer?.observe(rootRef.current);
      window.addEventListener('resize', clampIntoView);
      return () => { observer?.disconnect(); window.removeEventListener('resize', clampIntoView); };
    }, [visible, expanded]);

    // 展开时按 Esc 收起；不拦截事件，宿主自己的 Esc 逻辑照常。
    React.useEffect(() => {
      if (!visible || !expanded) return undefined;
      const onKey = (event) => {
        if (event.isComposing || event.defaultPrevented) return;
        if (event.key === '/' && rootRef.current?.contains(event.target) && event.target.tagName !== 'INPUT') {
          event.preventDefault();
          setFinding(true);
          searchRef.current?.focus();
        }
        if (event.key === 'Escape') { setPos(collapsedPosRef.current); setExpanded(false); }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [visible, expanded]);

    React.useEffect(() => {
      if (finding && expanded) searchRef.current?.focus();
    }, [finding, expanded]);
    if (!visible || !player) return null;

    const savePos = (next) => {
      try { safeStorage()?.setItem(WIDGET_POS_KEY, JSON.stringify(next)); } catch { /* 忽略 */ }
    };

    const startDrag = (event, skipButtons) => {
      if (event.button !== undefined && event.button !== 0) return;
      if (skipButtons && event.target && typeof event.target.closest === 'function' && event.target.closest('button, select, input, label')) return;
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
      try { selectPanel(panelId); } catch { /* 面板尚未注册时保持当前位置 */ }
    };
    const submitSearch = () => {
      const keyword = query.trim();
      if (!keyword) return;
      player.setView('search');
      player.setKeyword(keyword, { autoSearch: false });
      player.search();
    };
    const changeSearch = (value, meta = {}) => {
      if (meta.composing) {
        player.setKeyword(value, { autoSearch: false });
        return;
      }
      if (!value.trim()) {
        if (!breeze) setFinding(true);
        player.setKeyword('');
        return;
      }
      player.setView('search');
      player.setKeyword(value);
    };
    const clearSearch = () => {
      setFinding(false);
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

    const dragProps = {
      onPointerDown: event => startDrag(event, true),
      onPointerMove: moveDrag, onPointerUp: endDrag, onPointerCancel: endDrag,
    };
    const nextStyle = styleOrder[(styleOrder.indexOf(layout) + 1) % styleOrder.length];
    const changeStyle = () => {
      const value = nextStyle;
      setLayout(value);
      if (value === 'breeze') setFinding(false);
      try { safeStorage()?.setItem(STYLE_KEY, value); } catch { /* 仅记住本次选择 */ }
    };
    const action = (name, label, onClick, props = {}) => h('button', {
      type: 'button', className: 'acw-icon-btn', title: label, 'aria-label': label, onClick, ...props,
    }, h(Icon, { name, size: 18 }));
    const searchButton = action('search', '搜索歌曲', () => {
      setFinding(true);
      searchRef.current?.focus();
    });
    const toolbar = h('div', { className: 'acw-tools' },
      stack && !searchOpen && searchButton,
      h('button', {
        type: 'button', className: 'acw-icon-btn acw-style', onClick: changeStyle,
        title: `当前：${styles[layout]}，点击切换到${styles[nextStyle]}`,
        'aria-label': `切换样式到${styles[nextStyle]}`,
      }, h(Icon, { name: 'grid', size: 16 })),
      h('button', { type: 'button', className: 'acw-icon-btn', title: '打开音影院', 'aria-label': '打开音影院', onClick: openMain }, h(WidgetIcon, { name: 'panel' })),
      action('chevronDown', '收起', () => { setPos(collapsedPosRef.current); setExpanded(false); }));
    const [modeLabel, modeIcon] = MODE_LABELS[state.mode] || MODE_LABELS.list;
    const meta = h('div', { className: 'acw-head', title: '按住这里拖动', ...dragProps },
      !vista && h('span', { className: 'acw-avatar' }, cover || h(WidgetIcon, { name: 'music' })),
      h('div', { className: 'acw-meta' },
        h('div', { className: 'acw-heading' },
          h('div', { className: 'acw-title', title: track?.title }, track?.title || '音影院'),
          playing && !stack && equalizer(true)),
        h('div', { className: 'acw-sub' }, track ? (track.artist || '未知歌手') : '未在播放')));
    const controls = h('div', { className: 'acw-controls' },
      breeze && action(modeIcon, '播放模式：' + modeLabel, () => player.cycleMode()),
      vista && searchButton,
      action('prev', '上一首', () => player.prev(), { className: 'acw-ctl', disabled: !track }),
      h('button', {
        type: 'button', className: 'acw-ctl acw-ctl-play',
        title: resolving ? '正在加载音频…' : playing ? '暂停' : '播放',
        'aria-label': resolving ? '正在加载音频…' : playing ? '暂停' : '播放',
        disabled: !track && !playing, onClick: () => player.togglePlay(),
      }, resolving ? h(Spinner, { size: 16, color: breeze ? '#fff' : '#172642' }) : h(WidgetIcon, { name: playing ? 'pause' : 'play', size: 24 })),
      action('next', '下一首', () => player.next(), { className: 'acw-ctl', disabled: !track }),
      breeze && h('button', {
        type: 'button', className: 'acw-icon-btn acw-lyric-toggle', disabled: !track,
        title: !track ? '暂无播放' : state.floatLyrics ? '关闭悬浮歌词' : '开启悬浮歌词',
        'aria-label': '悬浮歌词', 'aria-pressed': state.floatLyrics,
        onClick: () => player.toggleFloatLyrics(),
      }, '词'),
      vista && action('queue', '播放队列', () => {
        if (searchOpen) clearSearch();
        setDrawer(searchOpen || !drawer);
      }, { 'aria-expanded': listOpen && !searchOpen }));
    const progressBar = h('div', { className: 'acw-progress-row' },
      h('span', { className: 'acw-time' }, fmtTime(state.position)),
      h('input', {
        className: 'acw-progress', type: 'range', min: 0, max: 1000, step: 1, value: progress,
        disabled: !track || duration <= 0, 'aria-label': '播放进度', style: { '--fill': progressFill },
        onChange: event => player.seek((Number(event.target.value) / 1000) * duration),
      }),
      h('span', { className: 'acw-time' }, duration > 0 ? fmtTime(duration) : '--:--'));
    const message = resultsMode && state.searchPending && !list.length ? '正在搜索…'
      : resultsMode && state.searchError ? state.searchError
        : list.length ? '' : resultsMode ? '没有找到相关歌曲，换个关键词试试' : '队列是空的，搜首歌听听吧';
    const search = (breeze || searchOpen) && h('form', {
      className: 'acw-search', role: 'search', onSubmit: e => { e.preventDefault(); if (!composingRef.current) submitSearch(); },
      onKeyDown: e => { if (e.key === 'Escape' && !composingRef.current) { e.preventDefault(); clearSearch(); searchRef.current?.blur(); } },
    },
      h(Icon, { name: 'search', size: 16 }),
      h('input', {
        ref: searchRef, className: 'acw-search-input', type: 'search', placeholder: stack ? '歌曲或歌手' : '搜索歌曲或歌手', 'aria-label': '搜索歌曲',
        value: query, autoComplete: 'off', spellCheck: false,
        onChange: e => changeSearch(e.target.value, { composing: composingRef.current }),
        onCompositionStart: () => { composingRef.current = true; },
        onCompositionEnd: e => { composingRef.current = false; changeSearch(e.target.value); },
      }),
      query && action('close', '清空搜索', clearSearch),
      !breeze && h('button', { type: 'button', className: 'acw-cancel', onClick: clearSearch }, '取消'));
    const heading = h('button', {
      type: 'button', className: 'acw-list-head', 'aria-expanded': listOpen,
      onClick: () => {
        if (searchOpen) { clearSearch(); setCompact(false); setDrawer(true); }
        else if (vista) setDrawer(false);
        else setCompact(!compact);
      },
    }, resultsMode ? '搜索结果' : '播放队列',
    h('span', { className: 'acw-list-count' }, `${list.length} 首`),
    h(Icon, { name: searchOpen || vista ? 'close' : 'chevronDown', size: 16 }));

    return h('div', {
      ref: rootRef,
      className: `audio-cinema-float-widget${expanded ? ' is-expanded' : ''}${playing ? ' is-playing' : ''}`,
      style: { left: `${pos.x}px`, top: `${pos.y}px` },
      'data-audio-cinema-return': 'true',
    },
    expanded
      ? h('section', { className: 'acw-card acw-' + layout, 'aria-label': '音影院悬浮播放器' },
        h('div', { className: 'acw-grip', title: '拖动浮窗', ...dragProps }),
        stack && h('div', { className: 'acw-top', ...dragProps }, searchOpen ? search : heading, toolbar),
        h('div', { className: 'acw-player' + (vista && listOpen ? ' is-short' : '') },
          vista && h('div', { className: 'acw-art', ...dragProps }, cover),
          !stack && toolbar, meta, progressBar, controls),
        state.status === 'error' && state.error && h('div', { className: 'acw-error', role: 'alert', title: state.error }, state.error),
        !stack && search,
        (breeze || (vista && listOpen && !searchOpen)) && heading,
        listOpen && h(SongList, { player, list, currentKey: track && player.keyOf(track), playing, resultsMode, thumbnails: !breeze, message }))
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

  return FloatingReturn;
}
