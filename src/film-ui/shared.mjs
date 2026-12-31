import { mediaIcons } from '../media-icons.mjs';
import * as React from 'react';
import * as Controls from 'controls';
const h = React.createElement;
const AF_ICONS = {
  ...mediaIcons,
  film: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7.5 4v16"/><path d="M16.5 4v16"/><path d="M3 9h4.5"/><path d="M3 15h4.5"/><path d="M16.5 9H21"/><path d="M16.5 15H21"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  stop: '<rect fill="currentColor" stroke="none" x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  pause: '<rect fill="currentColor" stroke="none" x="6.5" y="5.5" width="4" height="13" rx="1.2"/><rect fill="currentColor" stroke="none" x="13.5" y="5.5" width="4" height="13" rx="1.2"/>',
  prev: '<path d="M6 6v12"/><path fill="currentColor" stroke="none" d="M18 6.5v11L9.5 12 18 6.5z"/>',
  next: '<path d="M18 6v12"/><path fill="currentColor" stroke="none" d="M6 6.5v11L14.5 12 6 6.5z"/>',
  rewind: '<path fill="currentColor" stroke="none" d="M11.5 6.5v11L4 12l7.5-5.5z"/><path fill="currentColor" stroke="none" d="M20 6.5v11L12.5 12 20 6.5z"/>',
  forward: '<path fill="currentColor" stroke="none" d="M12.5 6.5v11L20 12l-7.5-5.5z"/><path fill="currentColor" stroke="none" d="M4 6.5v11L11.5 12 4 6.5z"/>',
  volume: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  fullscreen: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>',
  exitFullscreen: '<path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.4 3.8 5.2 3.8 8.5s-1.3 6.1-3.8 8.5c-2.5-2.4-3.8-5.2-3.8-8.5S9.5 5.9 12 3.5z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 7.8h.01"/>',
};

function AfIcon({ name, size = 18 }) {
  const glyph = AF_ICONS[name] ?? '';
  const html = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph}</svg>`;
  return h('span', { className: 'af-icon', style: { width: size, height: size }, dangerouslySetInnerHTML: { __html: html } });
}

function afErr(error) {
  if (error && typeof error.message === 'string' && error.message) return error.message;
  return String(error ?? '未知错误');
}

function fmtDate(stamp) {
  if (!Number.isFinite(stamp) || stamp <= 0) return '';
  try {
    return new Date(stamp).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  } catch { return ''; }
}

function Poster({ url, extra = '' }) {
  const [loadedUrl, setLoadedUrl] = React.useState('');
  const [failedUrl, setFailedUrl] = React.useState('');
  const usable = typeof url === 'string' && /^https?:\/\//i.test(url) && failedUrl !== url;
  const loaded = loadedUrl === url;
  return h('div', { className: `af-poster ${extra}`.trim() },
    loaded && usable ? null : h('div', { className: 'af-poster-fallback' }, h(AfIcon, { name: 'film', size: 30 })),
    usable ? h('img', { alt: '', loading: 'lazy', draggable: false, src: url, onLoad: () => setLoadedUrl(url), onError: () => setFailedUrl(url) }) : null);
}

function StateBlock({ kind = 'loading', text }) {
  return h('div', { className: 'af-state' },
    kind === 'loading' ? h(Controls.Spinner, { size: 22, color: 'var(--af-accent-bright)' }) : h('div', { className: 'af-state-icon' }, h(AfIcon, { name: 'film', size: 30 })),
    h('div', { className: 'af-state-text' }, text));
}

/** actions: [{ label, icon, cls, onClick }] */
function EmptyState({ title, text, actions = [] }) {
  return h('div', { className: 'af-state' },
    h('div', { className: 'af-state-title' }, title),
    text ? h('div', { className: 'af-state-text' }, text) : null,
    actions.length ? h('div', { className: 'af-state-actions' }, actions.map((item, index) => h('button', {
      key: `${item.label}-${index}`, className: `af-btn ${item.cls || 'is-primary'}`, type: 'button', onClick: item.onClick,
    }, item.icon ? h(AfIcon, { name: item.icon, size: 16 }) : null, h('span', null, item.label)))) : null);
}

function ErrorState({ title, message, actions = [] }) {
  return h('div', { className: 'af-state' },
    h('div', { className: 'af-state-icon is-error' }, h(AfIcon, { name: 'info', size: 30 })),
    h('div', { className: 'af-state-title' }, title),
    h('div', { className: 'af-state-text' }, message),
    actions.length ? h('div', { className: 'af-state-actions' }, actions.map((item, index) => h('button', {
      key: `${item.label}-${index}`, className: `af-btn ${item.cls || 'is-primary'}`, type: 'button', onClick: item.onClick,
    }, item.icon ? h(AfIcon, { name: item.icon, size: 16 }) : null, h('span', null, item.label)))) : null);
}

/** 影视底部哨兵：滚动到接近底部时自动加载下一页，加载完若仍在可视区会继续补足。 */
function ScrollMore({ hasMore, loading, itemCount, onLoad }) {
  const sentinelRef = React.useRef(null);
  const liveRef = React.useRef({ hasMore, loading, onLoad });
  liveRef.current = { hasMore, loading, onLoad };
  React.useEffect(() => {
    if (!hasMore) return undefined;
    const sentinel = sentinelRef.current;
    if (!sentinel) return undefined;
    const root = (typeof sentinel.closest === 'function' && (sentinel.closest('.af-home-scroll') || sentinel.closest('.af-view'))) || null;
    const check = () => {
      const live = liveRef.current;
      if (!live.hasMore || live.loading) return;
      let rect;
      try { rect = sentinel.getBoundingClientRect(); } catch { return; }
      const bottom = root ? root.getBoundingClientRect().bottom : window.innerHeight;
      if (rect.top <= bottom + 220) {
        try { live.onLoad && live.onLoad(); } catch { /* 忽略单次加载异常 */ }
      }
    };
    const scroller = root || window;
    scroller.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(check) : 0;
    return () => {
      scroller.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    };
  }, [hasMore, loading, itemCount]);
  if (!hasMore) return null;
  return h('div', { className: 'af-more-auto', ref: sentinelRef, 'aria-live': 'polite' },
    loading
      ? h('span', { className: 'af-more-loading' }, h(Controls.Spinner, { size: 16, color: 'var(--af-accent-bright)' }), h('span', null, '正在加载更多…'))
      : h('span', { className: 'af-more-hint' }, '继续向下滚动加载更多'));
}

export { AfIcon, afErr, fmtDate, Poster, StateBlock, EmptyState, ErrorState, ScrollMore };
