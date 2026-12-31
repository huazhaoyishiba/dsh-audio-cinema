// 音乐界面共用基础组件与订阅工具。
import * as React from 'react';
import * as Controls from 'controls';

const h = React.createElement;

const ICONS = {
  list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
  headphones: '<path d="M3 15v-3a9 9 0 0 1 18 0v3"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  heart: '<path d="M12 20s-7-4.35-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.65 12 20 12 20z"/>',
  heartFilled: '<path fill="currentColor" stroke="none" d="M12 20s-7-4.35-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.65 12 20 12 20z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.66 3.13 3 7 3s7-1.34 7-3V5"/><path d="M5 12v7c0 1.66 3.13 3 7 3s7-1.34 7-3v-7"/>',
  play: '<path fill="currentColor" stroke="none" d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/>',
  pause: '<rect fill="currentColor" stroke="none" x="6.5" y="5" width="4" height="14" rx="1"/><rect fill="currentColor" stroke="none" x="13.5" y="5" width="4" height="14" rx="1"/>',
  prev: '<path fill="currentColor" stroke="none" d="M7 6h2v12H7zM19 6.6v10.8a.8.8 0 0 1-1.24.66L9.6 12.66a.8.8 0 0 1 0-1.32l8.16-5.4A.8.8 0 0 1 19 6.6z"/>',
  next: '<path fill="currentColor" stroke="none" d="M15 6h2v12h-2zM5 6.6v10.8a.8.8 0 0 0 1.24.66l8.16-5.4a.8.8 0 0 0 0-1.32L6.24 5.94A.8.8 0 0 0 5 6.6z"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  single: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/><path d="M12 10v4"/><path d="M10.5 11l1.5-1"/>',
  shuffle: '<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6"/><path d="M22 9l-5 6"/>',
  lyrics: '<path d="M4 5h16v11H9l-5 4V5z"/><path d="M8 9h8"/><path d="M8 12h5"/>',
  queue: '<path d="M4 6h12"/><path d="M4 11h12"/><path d="M4 16h7"/><circle cx="17" cy="17" r="2"/><path d="M19 17V9l3-1"/>',
  close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="M11 18l-6-6 6-6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  download: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3"/><path d="M20 20v-4h-4"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M3 9.5h5M3 14.5h5M16 9.5h5M16 14.5h5"/>',
  server: '<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/><path d="M7 7.5h.01"/><path d="M7 16.5h.01"/>',
  widget: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 15h10M8 8h8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
};

function Icon({ name, size = 20 }) {
  return h('span', {
    className: 'ac-icon',
    style: { width: `${size}px`, height: `${size}px` },
    'aria-hidden': 'true',
    dangerouslySetInnerHTML: { __html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>` },
  });
}

function fmtTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hr = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return hr > 0 ? `${hr}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

const QUALITY_LABELS = { '128k': '标准 128k', '320k': '高品质 320K', flac: '无损 FLAC', flac24bit: 'Hi-Res 24bit' };
const MODE_LABELS = { list: ['列表循环', 'loop'], single: ['单曲循环', 'single'], shuffle: ['随机播放', 'shuffle'] };
/** 只有播放条和歌词需要逐次跟随进度，列表和设置只订阅普通状态更新。 */
function usePlayerTick(player, followProgress = false) {
  const [, tick] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => player.subscribe(() => tick(), { progress: followProgress }), [player, followProgress]);
  return player.state;
}

function TrackCover({ track, small = false }) {
  const url = track?.cover || '';
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [url]);
  return h('div', { className: `ac-cover-box${small ? ' ac-cover-sm' : ''}${url && !failed ? ' has-cover' : ''}` },
    url && !failed ? h('img', { className: 'ac-cover', alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', src: url, onError: () => setFailed(true) }) : null,
    h('span', { className: 'ac-cover-fallback' }, h(Icon, { name: 'music', size: small ? 16 : 22 })),
  );
}

function EmptyState({ title, desc, action }) {
  return h('div', { className: 'ac-empty' },
    h('div', { className: 'ac-empty-title' }, title),
    h('div', { className: 'ac-empty-desc' }, desc),
    action ?? null,
  );
}

function TrackRow({ player, track, index, list, variant, onRemove }) {
  const state = player.state;
  const current = player.currentTrack();
  const isCurrent = !!current && player.keyOf(current) === player.keyOf(track);
  const playing = isCurrent && state.status === 'playing';
  const liked = player.isFavorite(track);
  const activate = () => { if (variant === 'queue') player.playAt(index); else player.playList(list, index); };
  const onKeyDown = (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } };
  return h('div', { className: `ac-row${isCurrent ? ' is-current' : ''}${variant === 'queue' ? ' ac-queue-row' : ''}`, 'data-index': String(index), role: 'button', tabIndex: 0, onClick: activate, onKeyDown },
    h('div', { className: 'ac-row-index' }, playing
      ? h('span', { className: 'ac-eq', 'aria-label': '正在播放' }, h('i'), h('i'), h('i'))
      : (isCurrent ? h(Icon, { name: 'volume', size: 16 }) : String(index + 1))),
    variant === 'queue' ? h(TrackCover, { track, small: true }) : null,
    h('div', { className: 'ac-row-main' }, h('div', { className: 'ac-row-title', title: track.title }, track.title), h('div', { className: 'ac-row-sub' }, track.artist || '未知歌手')),
    h('div', { className: 'ac-row-album' }, track.album || '—'),
    h('div', { className: 'ac-row-duration' }, track.duration ? fmtTime(track.duration) : '--:--'),
    h('button', { className: `ac-icon-btn ac-like${liked ? ' is-liked' : ''}`, type: 'button', title: liked ? '取消收藏' : '收藏', 'aria-label': liked ? '取消收藏' : '收藏', onClick: (event) => { event.stopPropagation(); player.toggleFavorite(track); } }, h(Icon, { name: liked ? 'heartFilled' : 'heart', size: 17 })),
    onRemove ? h('button', { className: 'ac-icon-btn ac-queue-remove', type: 'button', title: '从队列移除', 'aria-label': '从队列移除', onClick: (event) => { event.stopPropagation(); onRemove(); } }, h(Icon, { name: 'close', size: 14 })) : null,
  );
}

function ListColumns() {
  return h('div', { className: 'ac-columns' },
    ['#', '歌曲', '歌手', '专辑', '时长', '收藏'].map((name) => h('span', { key: name }, name)));
}


/** 搜索结果底部哨兵：滚动到接近底部时自动加载下一页，加载完若仍在可视区会继续补足。 */
function LoadMore({ hasMore, loading, itemCount, onLoad }) {
  const sentinelRef = React.useRef(null);
  const liveRef = React.useRef({ hasMore, loading, onLoad });
  liveRef.current = { hasMore, loading, onLoad };
  React.useEffect(() => {
    if (!hasMore) return undefined;
    const sentinel = sentinelRef.current;
    if (!sentinel) return undefined;
    const root = (typeof sentinel.closest === 'function' && sentinel.closest('.ac-view')) || null;
    const check = () => {
      const live = liveRef.current;
      if (!live.hasMore || live.loading || !sentinel.getClientRects().length) return;
      let rect;
      try { rect = sentinel.getBoundingClientRect(); } catch { return; }
      const bottom = root ? root.getBoundingClientRect().bottom : window.innerHeight;
      if (rect.top <= bottom + 160) {
        try { live.onLoad && live.onLoad(); } catch { /* 忽略单次加载异常 */ }
      }
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(check) : null;
    observer?.observe(sentinel);
    const scroller = root || window;
    scroller.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(check) : 0;
    return () => {
      observer?.disconnect();
      scroller.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    };
  }, [hasMore, loading, itemCount]);
  if (!hasMore) return null;
  return h('div', { className: 'ac-more ac-more-auto', ref: sentinelRef, 'aria-live': 'polite' },
    loading
      ? h('span', { className: 'ac-more-loading' }, h(Controls.Spinner, { size: 16, color: 'var(--ac-primary)' }), h('span', null, '正在加载更多…'))
      : h('span', { className: 'ac-more-hint' }, '继续向下滚动加载更多'));
}

export { Icon, fmtTime, QUALITY_LABELS, MODE_LABELS, usePlayerTick, TrackCover, EmptyState, TrackRow, ListColumns, LoadMore };
