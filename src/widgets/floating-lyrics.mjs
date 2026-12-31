import * as React from 'react';
import { widgetClamp, WidgetIcon } from './shared.mjs';
const h = React.createElement;

export function createFloatingLyrics({ sharedPlayer, safeStorage }) {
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
    const visible = !!(player && state && !state.filmOpen && state.floatLyrics && track);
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
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(clampIntoView) : null;
      if (rootRef.current) observer?.observe(rootRef.current);
      window.addEventListener('resize', clampIntoView);
      return () => { observer?.disconnect(); window.removeEventListener('resize', clampIntoView); };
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

  return FloatingLyrics;
}
