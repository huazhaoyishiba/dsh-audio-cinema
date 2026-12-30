// 音影院界面层（音乐）：React 组件实现，落雪音乐风格；无 JSX，用 React.createElement。
// 播放控制与状态仍由 src/player.mjs 的控制器负责（与框架无关），这里只订阅并渲染。
// 由构建脚本内联为工厂作用域模块：可使用 React、FilmUI（影视组件模块）。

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

// 酷我公开分类编号。热门标签复用下方分类，避免用标签文案搜索单曲。
const PLAYLIST_GROUPS = [
  ['热门标签', '运动:366 情歌:2200 经典:1265 网络:621 短视频:2189 KTV:361 DJ:168 睡眠:354 轻音乐:173 古风:127 伤感:146 广场舞:334'],
  ['主题', '短视频:2189 经典:1265 情歌:2200 BGM:2199 演唱会:2212 游戏:1877 怀旧:155 合唱:2201 网络:621 儿童:171 ACG:181 影视:180 网红:1879 春节:2190 翻唱:1848'],
  ['场景', '开车:376 运动:366 睡眠:354 跳舞:378 学习:1876 清晨:353 KTV:361 店铺专用:263 校园:382 旅行:375 工作:386 广场舞:334 通勤:2202 宅家:2203 Citywalk:2214 露营:2213'],
  ['心情', '伤感:146 解压:62 励志:58 开心:143 甜蜜:137 兴奋:139 安静:67 思念:160'],
  ['年代', '00后:640 90后:639 80后:638 70后:637'],
  ['流派', '流行:393 DJ:168 古风:127 佛乐:220 轻音乐:173 纯音乐:577 电子:391 喊麦:216 3D:1366 器乐:578 摇滚:389 民歌:1921 民谣:392 古典:390 嘻哈:387 乡村:399 爵士:397 R&B:394'],
  ['语种', '华语:37 欧美:35 韩语:1093 粤语:13 日语:1091 小语种:12'],
].map(([label, tags]) => [label, tags.split(' ').map((pair) => {
  const [name, id] = pair.split(':');
  return { name, id };
})]);

function PlaylistMenu({ tag, order, onTag, onOrder, layout, onLayout }) {
  const [open, setOpen] = React.useState(false);
  const root = React.useRef(null);
  const trigger = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const chip = (item) => h('button', {
    type: 'button', key: item.id, className: 'ac-genre', 'aria-pressed': item.id === tag.id,
    onClick: () => { setOpen(false); onTag(item); trigger.current?.focus(); },
  }, item.name);
  return h('nav', { className: 'ac-playlist-menu', ref: root, 'aria-label': '歌单分类与排序' },
    h('button', {
      className: 'ac-genre-trigger', type: 'button', ref: trigger, 'aria-expanded': open,
      onClick: () => setOpen(!open),
    }, tag.name, h(Icon, { name: 'chevronDown', size: 15 })),
    open && h('div', { className: 'ac-genre-popup' },
      PLAYLIST_GROUPS.map(([label, tags]) => h('section', { key: label },
        h('h3', null, label), h('div', null, tags.map(chip))))),
    ['最热', '最新'].map((label) => h('button', {
      key: label, type: 'button', 'aria-pressed': label === order,
      title: label === '最热' ? '当前分类结果按播放量排序' : '当前分类结果按歌单编号从大到小排列',
      onClick: () => { setOpen(false); onOrder(label); },
    }, label)),
    onLayout && h('div', { className: 'ac-layout-switch', role: 'group', 'aria-label': '歌单视图' },
      [['list', '列表视图'], ['grid', '卡片视图']].map(([mode, label]) => h('button', {
        key: mode, type: 'button', title: label, 'aria-label': label, 'aria-pressed': layout === mode,
        onClick: () => { setOpen(false); onLayout(mode); },
      }, h(Icon, { name: mode, size: 17 })))));
}

function PlaylistStatus({ loading, error, retry, empty }) {
  if (loading) return h('div', { className: 'ac-loading' }, h(Controls.Spinner, { size: 18 }), '加载中…');
  if (!error) return h(EmptyState, { title: empty, desc: '请换个分类或歌单试试。' });
  return h(EmptyState, { title: '加载失败', desc: error,
    action: h('button', { type: 'button', className: 'ac-btn ac-btn-primary', onClick: retry }, '重试') });
}

function PlaylistDetail({ item, rpc, player, back }) {
  const [page, setPage] = React.useState(1);
  const [attempt, retry] = React.useReducer((n) => n + 1, 0);
  const [result, setResult] = React.useState({ tracks: [], loading: true });
  React.useEffect(() => {
    let alive = true;
    setResult((prev) => ({ ...prev, loading: true, error: '' }));
    rpc.playlistTracks({ id: item.id, page }).then(({ tracks, hasMore }) => {
      if (!alive) return;
      setResult((prev) => {
        const list = page === 1 ? [] : prev.tracks;
        const seen = new Set(list.map(player.keyOf));
        const extra = tracks.filter((track) => !seen.has(player.keyOf(track)));
        return { tracks: list.concat(extra), hasMore: hasMore && extra.length > 0, loading: false };
      });
    }).catch((error) => {
      if (alive) setResult((prev) => ({ ...prev, loading: false, error: error.message || '网络错误' }));
    });
    return () => { alive = false; };
  }, [rpc, player, item.id, page, attempt]);
  const { tracks, loading, error, hasMore } = result;
  return h('div', { className: 'ac-playlist-detail' },
    h('div', { className: 'ac-list-head' },
      h('button', { type: 'button', className: 'ac-playlist-back', onClick: back }, h(Icon, { name: 'arrowLeft', size: 14 }), '返回歌单'),
      h('span', { title: item.name }, item.name), h('span', { className: 'ac-list-count' }, item.total + ' 首')),
    h('div', { className: 'ac-view' },
      tracks.length > 0 && h(React.Fragment, null, h(ListColumns),
        h('div', { className: 'ac-list' }, tracks.map((track, index) =>
          h(TrackRow, { key: player.keyOf(track) + ':' + index, player, track, index, list: tracks, variant: 'playlist' })))),
      !tracks.length || error ? h(PlaylistStatus, { loading, error, retry, empty: '歌单暂无曲目' })
        : h(LoadMore, { hasMore, loading, itemCount: tracks.length, onLoad: () => setPage(page + 1) })));
}

function PlaylistCatalog({ rpc, tag, order, layout, onSelect }) {
  const [result, setResult] = React.useState({ loading: true, items: [] });
  const [attempt, retry] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    let alive = true;
    setResult({ loading: true, items: [] });
    rpc.playlists({ id: tag.id }).then((items) => {
      if (alive) setResult({ loading: false, items });
    }).catch((error) => {
      if (alive) setResult({ loading: false, items: [], error: error.message || '网络错误' });
    });
    return () => { alive = false; };
  }, [rpc, tag.id, attempt]);
  const sorted = React.useMemo(() => [...result.items].sort(order === '最热'
    ? (a, b) => b.plays - a.plays : (a, b) => Number(b.id) - Number(a.id)), [result.items, order]);
  if (!sorted.length) return h(PlaylistStatus, { ...result, retry, empty: '该分类暂无歌单' });
  const cards = layout === 'grid';
  return h('div', { className: 'ac-view ac-catalog' + (cards ? ' ac-catalog-grid' : ''), key: order + layout },
    !cards && h('div', { className: 'ac-catalog-labels' }, h('span', null, '歌单名称'), h('span', null, '创建者'), h('span', null, '歌曲'), h('span', null, '播放量')),
    sorted.map((item) => {
      const plays = item.plays >= 10000 ? +(item.plays / 10000).toFixed(1) + ' 万' : item.plays;
      return h('button', {
        type: 'button', className: cards ? 'ac-playlist-card' : 'ac-playlist-row',
        key: item.id, onClick: () => onSelect(item), title: item.name,
      }, cards ? h('div', { className: 'ac-card-art' },
        h(TrackCover, { track: item }),
        h('span', { className: 'ac-card-plays', 'aria-label': '播放量 ' + plays }, h(Icon, { name: 'headphones', size: 13 }), plays))
        : h(TrackCover, { track: item }),
      h('strong', null, item.name), h('span', { className: 'ac-card-creator' }, item.creator || '—'),
      h('span', null, item.total + ' 首'), !cards && h('span', null, plays),
      !cards && h(Icon, { name: 'chevronDown', size: 14 }));
    }));
}

function PlaylistHome({ rpc, player }) {
  const [layout, setLayout] = React.useState('list');
  const [tag, setTag] = React.useState(PLAYLIST_GROUPS[0][1][0]);
  const [order, setOrder] = React.useState('最新');
  const [detail, setDetail] = React.useState(null);
  return h('div', { className: 'ac-playlist-home' },
    h(PlaylistMenu, { tag, order, layout, onLayout: detail ? null : setLayout,
      onTag: (item) => { setDetail(null); setTag(item.id ? item : PLAYLIST_GROUPS[0][1][0]); },
      onOrder: (label) => { setDetail(null); setOrder(label); } }),
    h('div', { className: 'ac-playlist-body', hidden: !!detail },
      h(PlaylistCatalog, { key: tag.id, rpc, tag, order, layout, onSelect: setDetail })),
    detail && h(PlaylistDetail, { item: detail, rpc, player, back: () => setDetail(null) }));
}

function SearchView({ player, rpc }) {
  const state = player.state;
  const snapshot = state.snapshot;
  if (!snapshot) {
    return h('div', { className: 'ac-empty' },
      h(Controls.Spinner, { size: 30, thickness: 3, color: 'var(--ac-primary)' }),
      h('div', { className: 'ac-empty-title' }, state.error || '正在连接音源服务…'),
      state.error ? h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => location.reload() }, h('span', null, '重新加载')) : null);
  }
  if (!state.resultKeyword && !state.searching) {
    const active = snapshot.sources.find((item) => item.id === snapshot.activeSourceId);
    const playlistProvider = active?.kind === 'lx' && active.providers.find((p) => p.id === 'kw');
    if (!playlistProvider || state.provider !== 'kw') return h(EmptyState, {
      title: '搜索歌曲', desc: '输入歌名、歌手或专辑，搜索当前平台的歌曲。',
      action: playlistProvider && h('button', { type: 'button', className: 'ac-btn ac-btn-ghost', onClick: () => player.setProvider('kw') }, '切换到' + playlistProvider.name + '浏览歌单'),
    });
    return h(PlaylistHome, { key: active.id, player, rpc });
  }
  if (state.searching && state.result.length === 0) {
    return h('div', { className: 'ac-loading' }, h(Controls.Spinner, { size: 18, color: 'var(--ac-primary)' }), h('span', null, `正在搜索 “${state.keyword.trim() || state.resultKeyword}”…`));
  }
  if (state.searchError && state.result.length === 0) {
    return h(EmptyState, { icon: 'refresh', title: '搜索失败', desc: state.searchError, action: h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => player.search() }, '重试') });
  }
  if (state.result.length === 0) {
    return h(EmptyState, { icon: 'search', title: '没有找到相关歌曲', desc: '换个关键词，或切换搜索平台后再试。', action: h('button', { className: 'ac-btn ac-btn-ghost', type: 'button', onClick: () => player.search() }, '重新搜索') });
  }
  return h(React.Fragment, null,
    state.searchError ? h('div', { className: 'ac-inline-error' }, state.searchError) : null,
    h(ListColumns),
    h('div', { className: 'ac-list' }, state.result.map((track, index) => h(TrackRow, { key: `${player.keyOf(track)}:${index}`, player, track, index, list: state.result, variant: 'search' }))),
    h(LoadMore, {
      hasMore: state.resultHasMore && !state.searchError, loading: state.searching, itemCount: state.result.length,
      onLoad: () => player.search({ append: true }),
    }),
  );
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
      if (!live.hasMore || live.loading) return;
      let rect;
      try { rect = sentinel.getBoundingClientRect(); } catch { return; }
      const bottom = root ? root.getBoundingClientRect().bottom : window.innerHeight;
      if (rect.top <= bottom + 160) {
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
  return h('div', { className: 'ac-more ac-more-auto', ref: sentinelRef, 'aria-live': 'polite' },
    loading
      ? h('span', { className: 'ac-more-loading' }, h(Controls.Spinner, { size: 16, color: 'var(--ac-primary)' }), h('span', null, '正在加载更多…'))
      : h('span', { className: 'ac-more-hint' }, '继续向下滚动加载更多'));
}

function FavoritesView({ player }) {
  const state = player.state;
  const favorites = state.snapshot?.favorites ?? [];
  if (!favorites.length) {
    return h(EmptyState, { icon: 'heart', title: '收藏夹还是空的', desc: '在搜索结果里点一下 ♡，喜欢的歌就会出现在这里。', action: h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => player.setView('search') }, '去搜索音乐') });
  }
  return h(React.Fragment, null,
    h('div', { className: 'ac-list-head' },
      h('span', null, '我的收藏'),
      h('span', { className: 'ac-list-count' }, `${favorites.length} 首`),
      h('button', { className: 'ac-btn ac-btn-primary ac-head-action', type: 'button', onClick: () => player.playList(favorites, 0) }, h(Icon, { name: 'play', size: 14 }), h('span', null, '播放全部'))),
    h(ListColumns),
    h('div', { className: 'ac-list' }, favorites.map((track, index) => h(TrackRow, { key: `${player.keyOf(track)}:${index}`, player, track, index, list: favorites, variant: 'favorites' }))),
  );
}

function HistoryView({ player }) {
  const state = player.state;
  const history = state.snapshot?.history ?? [];
  if (!history.length) {
    return h(EmptyState, { icon: 'history', title: '还没有播放记录', desc: '播放过的歌曲会自动记录在这里。', action: h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => player.setView('search') }, '去搜索音乐') });
  }
  return h(React.Fragment, null,
    h('div', { className: 'ac-list-head' },
      h('span', null, '最近播放'),
      h('span', { className: 'ac-list-count' }, `${history.length} 首`),
      h('button', { className: 'ac-btn ac-btn-primary ac-head-action', type: 'button', onClick: () => player.playList(history, 0) }, h(Icon, { name: 'play', size: 14 }), h('span', null, '播放全部')),
      h('button', { className: 'ac-btn ac-btn-ghost', type: 'button', onClick: () => player.clearHistory() }, h(Icon, { name: 'trash', size: 14 }), h('span', null, '清空'))),
    h(ListColumns),
    h('div', { className: 'ac-list' }, history.map((track, index) => h(TrackRow, { key: `${player.keyOf(track)}:${index}`, player, track, index, list: history, variant: 'history' }))),
  );
}

/** 设置面板内嵌的音源管理页：沿用音源卡片，但把导入表单放在面板内部，不再切到独立主视图。 */
function SourceManager({ player, rpc }) {
  const state = player.state;
  const snapshot = state.snapshot;
  const [exporting, setExporting] = React.useState(false);
  if (!snapshot) return h('div', { className: 'ac-manager-loading' }, h(Controls.Spinner, { size: 18, color: 'var(--ac-set-primary)' }), h('span', null, '正在读取音源配置…'));
  const canExport = snapshot.sources.length > 0 && typeof rpc?.exportSources === 'function';
  const exportSources = async () => {
    if (exporting || !canExport) return;
    setExporting(true);
    try {
      const backup = await rpc.exportSources();
      Controls.downloadJsonFile(backup, Controls.exportFilename('music'));
      Controls.message.show(`已导出 ${backup.sources.length} 个音源，可通过「导入音源」恢复。`, 'ok');
    } catch (error) {
      Controls.message.show(`导出失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
      setExporting(false);
    }
  };
  const cards = snapshot.sources.map((source) => {
    const active = source.id === snapshot.activeSourceId;
    return h('div', { key: source.id, className: `ac-source-card${active ? ' is-active' : ''}` },
      h('div', { className: 'ac-source-head' },
        h('div', { className: 'ac-source-title' },
          h('span', { className: 'ac-source-name' }, source.name),
          active ? h('span', { className: 'ac-badge ac-badge-active' }, h(Icon, { name: 'check', size: 12 }), '当前音源') : null,
          h('span', { className: 'ac-badge' }, '已导入'),
          source.kind === 'lx' ? h('span', { className: 'ac-badge' }, 'LX 脚本') : null),
        h('div', { className: 'ac-source-actions' },
          !active ? h('button', { className: 'ac-btn ac-btn-primary ac-btn-sm', type: 'button', onClick: () => player.activateSource(source.id) }, h('span', null, '设为当前')) : null,
          h('button', { className: 'ac-btn ac-btn-ghost ac-btn-sm', type: 'button', onClick: () => player.removeSource(source.id) }, h(Icon, { name: 'trash', size: 14 }), h('span', null, '移除')))),
      source.description ? h('p', { className: 'ac-source-desc' }, source.description) : null,
      h('div', { className: 'ac-source-meta' },
        h('div', { className: 'ac-source-meta-row' }, h('span', { className: 'ac-meta-label' }, '支持平台'), h('div', { className: 'ac-meta-values' }, source.providers.map((p) => h('span', { key: p.id, className: 'ac-tag' }, p.name)))),
        h('div', { className: 'ac-source-meta-row' }, h('span', { className: 'ac-meta-label' }, '可用音质'), h('div', { className: 'ac-meta-values' }, source.qualitys.map((q) => h('span', { key: q, className: 'ac-tag ac-tag-quality' }, q)))),
        source.origin?.type === 'url' && source.origin.url ? h('div', { className: 'ac-source-meta-row' }, h('span', { className: 'ac-meta-label' }, '配置来源'), h('span', { className: 'ac-source-origin', title: source.origin.url }, source.origin.url)) : null),
    );
  });
  return h('div', { className: 'ac-source-manager', 'data-music-manager': '' },
    h('div', { className: 'ac-manager-bar' },
      h('div', { className: 'ac-manager-summary' },
        h('strong', null, `已导入 ${snapshot.sources.length} 个音源`)),
      h('div', { className: 'ac-manager-actions' },
        h('button', {
          className: 'ac-btn ac-btn-ghost ac-manager-export', type: 'button', 'data-source-export': '',
          title: canExport ? `导出全部 ${snapshot.sources.length} 个音源为 JSON` : '还没有可导出的音源',
          disabled: exporting || !canExport, onClick: exportSources,
        }, h(Icon, { name: 'download', size: 15 }), h('span', null, exporting ? '导出中…' : '导出音源')),
        h('button', {
          className: `ac-btn ac-manager-toggle ${state.importOpen ? 'ac-btn-ghost' : 'ac-btn-primary'}`,
          type: 'button', 'data-source-import-toggle': '', 'aria-expanded': state.importOpen ? 'true' : 'false',
          disabled: state.importBusy, onClick: () => player.openImport(!state.importOpen),
        }, h(Icon, { name: state.importOpen ? 'close' : 'plus', size: 15 }), h('span', null, state.importOpen ? '收起导入' : '导入音源')))),
    h('div', { className: 'ac-manager-scroll' },
      state.importOpen ? h('div', { className: 'ac-manager-import' }, h(MusicImport, { player })) : null,
      cards.length
        ? h('div', { className: 'ac-source-grid' }, cards)
        : h('div', { className: 'ac-manager-empty' }, '还没有导入音源。点击「导入音源」选择 JS/JSON 文件，或粘贴落雪自定义源地址。')));
}

function PlayBar({ player }) {
  const state = usePlayerTick(player, true);
  const track = player.currentTrack();
  const playing = state.status === 'playing';
  const resolving = state.status === 'resolving';
  const duration = state.duration || 0;
  const [drag, setDrag] = React.useState(null);
  const dragRef = React.useRef(null);
  React.useEffect(() => { if (!state.queue.length) { dragRef.current = null; setDrag(null); } }, [state.queue.length]);
  // 音量滑杆默认收起，点喇叭图标才弹出；点到别处或按 Esc 收起。
  const [volOpen, setVolOpen] = React.useState(false);
  const volRef = React.useRef(null);
  React.useEffect(() => {
    if (!volOpen) return undefined;
    const onDown = (event) => {
      const box = volRef.current;
      if (box && !box.contains(event.target)) setVolOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [volOpen]);
  const commitDrag = () => {
    if (dragRef.current === null) return;
    const value = dragRef.current;
    dragRef.current = null; setDrag(null);
    player.seek((value / 1000) * duration);
  };
  const progressValue = drag !== null ? drag : (duration > 0 ? Math.round(Math.min(1, state.position / duration) * 1000) : 0);
  const progressFill = drag !== null ? `${(drag / 1000) * 100}%` : `${duration > 0 ? Math.min(100, (state.position / duration) * 100) : 0}%`;
  const [modeText, modeIcon] = MODE_LABELS[state.mode] ?? MODE_LABELS.list;
  const volValue = state.muted ? 0 : state.volume;
  const playTitle = playing ? '暂停' : resolving ? '正在解析播放地址…' : '播放';
  const switched = track && state.playbackProvider && state.playbackProvider !== track.provider
    ? state.snapshot?.sources.flatMap(source => source.providers).find(p => p.id === state.playbackProvider)
    : null;
  const artist = track ? (track.artist || '未知歌手') + (switched ? ' · 已切换至' + switched.name : '') : '选择一首歌曲开始播放';
  const nowText = track?.title ? (state.status === 'error' ? (state.error || '播放失败') : fmtTime(state.position)) : '0:00';
  return h('footer', { className: `ac-playbar${playing ? ' is-playing' : ''}${state.status === 'error' ? ' is-error' : ''}` },
    h('div', { className: 'ac-bar-left' },
      !state.lyricsOpen && h('button', {
        className: 'ac-bar-cover', type: 'button', title: track ? '打开歌词' : '暂无播放', 'aria-label': '打开歌词',
        disabled: !track, onClick: () => player.toggleLyrics(true),
      }, h(TrackCover, { track })),
      h('div', { className: 'ac-bar-meta' },
        h('div', { className: 'ac-bar-title', title: track ? track.title : '' }, track ? track.title : '暂无播放'),
        h('div', { className: 'ac-bar-artist', title: artist }, artist))),
    h('div', { className: 'ac-bar-center' },
      h('div', { className: 'ac-controls' },
        h('button', { className: 'ac-ctl', type: 'button', title: '上一首', 'aria-label': '上一首', disabled: !track, onClick: () => player.prev() }, h(Icon, { name: 'prev', size: 22 })),
        h('button', { className: `ac-ctl ac-ctl-play${resolving ? ' is-loading' : ''}`, type: 'button', title: playTitle, 'aria-label': playTitle, disabled: !track && state.status !== 'playing', onClick: () => player.togglePlay() }, resolving ? h(Controls.Spinner, { size: 24, thickness: 2.5, color: '#ffffff' }) : h(Icon, { name: playing ? 'pause' : 'play', size: 24 })),
        h('button', { className: 'ac-ctl', type: 'button', title: '下一首', 'aria-label': '下一首', disabled: !track, onClick: () => player.next() }, h(Icon, { name: 'next', size: 22 }))),
      h('div', { className: 'ac-progress-row' },
        h('span', { className: `ac-time${state.status === 'error' && track ? ' is-error-text' : ''}`, title: state.status === 'error' ? (state.error || '') : '' }, nowText),
        h('input', {
          className: 'ac-progress', type: 'range', min: 0, max: 1000, step: 1, 'aria-label': '播放进度',
          value: progressValue, disabled: !track || state.status === 'idle' || duration <= 0,
          style: { '--fill': progressFill },
          onChange: (event) => { const v = Number(event.target.value); dragRef.current = v; setDrag(v); },
          onPointerUp: commitDrag, onTouchEnd: commitDrag, onKeyUp: commitDrag, onBlur: commitDrag,
        }),
        h('span', { className: 'ac-time' }, duration > 0 ? fmtTime(duration) : '--:--'))),
    h('div', { className: 'ac-bar-right' },
      h('button', { className: `ac-ctl ac-ctl-small${state.mode !== 'list' ? ' is-on' : ''}`, type: 'button', title: `播放模式：${modeText}（点击切换）`, 'aria-label': `播放模式：${modeText}（点击切换）`, onClick: () => player.cycleMode() }, h(Icon, { name: modeIcon, size: 20 })),
      h('div', {
        className: `ac-vol${volOpen ? ' is-open' : ''}`, ref: volRef,
        onKeyDown: (event) => { if (event.key === 'Escape' && volOpen) { event.stopPropagation(); setVolOpen(false); } },
      },
        h('button', {
          className: `ac-ctl ac-ctl-small${volOpen ? ' is-lit' : ''}`, type: 'button', title: volOpen ? '收起音量' : '调节音量', 'aria-label': '调节音量',
          'aria-expanded': volOpen ? 'true' : 'false', onClick: () => setVolOpen((open) => !open),
        }, h(Icon, { name: state.muted || state.volume === 0 ? 'mute' : 'volume', size: 20 })),
        volOpen && h('div', { className: 'ac-vol-pop', role: 'group', 'aria-label': '音量调节' },
          h('span', { className: 'ac-vol-value' }, String(Math.round(volValue * 100))),
          h('input', {
            className: 'ac-volume', type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': '音量', title: `音量 ${Math.round(volValue * 100)}%`,
            value: volValue, style: { '--fill': `${volValue * 100}%` }, onChange: (event) => player.setVolume(Number(event.target.value)),
          }),
          h('button', {
            className: `ac-vol-mute${state.muted || state.volume === 0 ? ' is-muted' : ''}`, type: 'button', title: state.muted ? '取消静音' : '静音', 'aria-label': state.muted ? '取消静音' : '静音',
            onClick: () => player.toggleMute(),
          }, h(Icon, { name: state.muted || state.volume === 0 ? 'mute' : 'volume', size: 14 })))),
      h('button', {
        className: `ac-ctl ac-ctl-small ac-lyric-toggle${state.floatLyrics ? ' is-lit' : ''}`, type: 'button', disabled: !track,
        title: !track ? '暂无播放' : state.floatLyrics ? '关闭悬浮歌词' : '悬浮歌词（显示在窗口上层，可拖动）', 'aria-label': '悬浮歌词', 'aria-pressed': state.floatLyrics ? 'true' : 'false',
        onClick: () => player.toggleFloatLyrics(),
      }, '词'),
      h('button', { className: `ac-ctl ac-ctl-small${state.queueOpen ? ' is-lit' : ''}`, type: 'button', title: '播放队列', 'aria-label': '播放队列', onClick: () => player.toggleQueue() }, h(Icon, { name: 'queue', size: 20 }))),
  );
}

function LyricsOverlay({ player }) {
  const state = usePlayerTick(player, true);
  const track = player.currentTrack();
  const coverUrl = track?.cover || '';
  const playing = state.status === 'playing';
  const [coverFailed, setCoverFailed] = React.useState(false);
  React.useEffect(() => setCoverFailed(false), [coverUrl]);
  const listRef = React.useRef(null);
  const current = state.lyrics.current;
  React.useEffect(() => {
    const box = listRef.current;
    if (!box) return;
    const active = box.children[Math.max(0, current)];
    if (active && typeof active.scrollIntoView === 'function') {
      try { active.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { active.scrollIntoView(); }
    }
  }, [current, state.lyrics.lines, state.lyrics.loading, state.lyrics.error]);
  const showCover = !!coverUrl && !coverFailed;
  const lyricBgStyle = coverUrl ? { backgroundImage: `url("${coverUrl.replace(/"/g, '%22')}")` } : undefined;
  let linesNode;
  if (state.lyrics.loading) {
    linesNode = h('div', { className: 'ac-lyric-hint' }, h(Controls.Spinner, { size: 16, color: '#ffffff' }), h('span', null, '正在加载歌词…'));
  } else if (!state.lyrics.lines.length) {
    linesNode = h('div', { className: 'ac-lyric-hint' }, state.lyrics.error || '暂无歌词，静静听歌吧');
  } else {
    linesNode = state.lyrics.lines.map((line, index) => h('div', { key: index, className: `ac-lyric-line${index === current ? ' is-current' : ''}${index < current ? ' is-past' : ''}`, role: 'listitem', 'data-index': String(index) }, line.text));
  }
  return h('div', { className: 'ac-lyrics-overlay' },
    h('div', { className: 'ac-lyric-bg', style: lyricBgStyle }),
    h('div', { className: 'ac-lyric-content' },
      h('button', { className: 'ac-overlay-close', type: 'button', title: '关闭歌词', 'aria-label': '关闭歌词', onClick: () => player.toggleLyrics(false) }, h(Icon, { name: 'close', size: 20 })),
      h('div', { className: 'ac-lyric-left' },
        h('div', { className: `ac-lyric-disc${playing ? ' is-spinning' : ''}` },
          showCover ? h('img', { alt: '', draggable: false, decoding: 'async', referrerPolicy: 'no-referrer', src: coverUrl, onError: () => setCoverFailed(true) }) : null,
          h('span', { className: 'ac-lyric-disc-hole' })),
        h('div', { className: 'ac-lyric-title' }, track ? track.title : ''),
        h('div', { className: 'ac-lyric-artist' }, track ? (track.artist || '未知歌手') : '')),
      h('div', { className: 'ac-lyric-right' }, h('div', { className: 'ac-lyric-lines', role: 'list', ref: listRef }, linesNode))),
    h(PlayBar, { player }),
  );
}

function QueuePanel({ player }) {
  const state = player.state;
  return h(React.Fragment, null,
    h('div', { className: 'ac-backdrop', hidden: !state.queueOpen, onClick: () => player.toggleQueue(false) }),
    h('div', { className: 'ac-queue-panel', hidden: !state.queueOpen },
      h('div', { className: 'ac-queue-head' },
        h('strong', null, '播放队列'),
        h('span', { className: 'ac-queue-count' }, `${state.queue.length} 首`),
        h('button', { className: 'ac-icon-btn', type: 'button', title: '关闭队列', 'aria-label': '关闭队列', onClick: () => player.toggleQueue(false) }, h(Icon, { name: 'close', size: 18 }))),
      h('div', { className: 'ac-queue-list' },
        !state.queue.length ? h('div', { className: 'ac-queue-empty' }, '播放队列是空的') : state.queue.map((track, index) => h(TrackRow, { key: `${player.keyOf(track)}:${index}`, player, track, index, list: state.queue, variant: 'queue', onRemove: () => player.removeFromQueue(index) })))),
  );
}

function MusicImport({ player }) {
  return h(Controls.SourceImport, {
    Icon, busy: player.state.importBusy, onSubmit: player.importSource,
  });
}

function ImportModal({ player }) {
  if (!player.state.importOpen) return null;
  const close = () => { if (!player.state.importBusy) player.openImport(false); };
  return h('div', { className: 'ac-modal-backdrop', onMouseDown: (event) => { if (event.target === event.currentTarget) close(); } },
    h('div', { className: 'ac-modal', role: 'dialog', 'aria-modal': true, 'aria-label': '导入音源' },
      h('button', { className: 'ac-icon-btn ac-import-close', type: 'button', 'aria-label': '关闭导入窗口', onClick: close },
        h(Icon, { name: 'close', size: 20 })),
      h(MusicImport, { player })));
}

/** 音乐与影视共用的设置面板：播放偏好、工作区偏好与开源致谢集中在这里，不再占用各自主区工具栏。 */
function SettingsPanel({
  onClose,
  player,
  version,
  floatingReturnEnabled,
  onFloatingReturnChange,
  pane = 'settings',
  onPaneChange,
  film,
  rpc,
}) {
  const state = usePlayerTick(player);
  const snapshot = state.snapshot;
  const active = snapshot?.sources.find((item) => item.id === snapshot.activeSourceId) ?? null;
  const qualities = active?.qualitys ?? [];
  const currentQuality = snapshot?.settings?.quality ?? '';
  const qualityValue = qualities.includes(currentQuality) ? currentQuality : (qualities[0] ?? '');
  const filmSnapshot = film.snapshot;
  const filmSources = Array.isArray(filmSnapshot?.sources) ? filmSnapshot.sources : [];
  const supportedSites = filmSources.filter((site) => site && site.supported);
  const hasEnabledSite = supportedSites.some((site) => site.isActive);
  const wantedFilmSite = filmSnapshot?.settings?.currentSiteId;
  const currentFilmSite = filmSources.find((site) => site.id === wantedFilmSite)
    || supportedSites.find((site) => site.isActive) || supportedSites[0] || null;
  const filmScopeValue = filmSnapshot?.settings?.scope === 'all' ? 'all' : 'site';
  const filmSiteOptions = supportedSites.map((site) => ({
    value: site.id,
    label: `${site.name}${site.isActive === false ? '（已停用）' : ''}`,
    disabled: site.isActive === false && site.id !== currentFilmSite?.id,
  }));
  if (currentFilmSite && !filmSiteOptions.some((item) => item.value === currentFilmSite.id)) {
    filmSiteOptions.unshift({
      value: currentFilmSite.id,
      label: `${currentFilmSite.name}${currentFilmSite.supported ? '（已停用）' : '（暂不支持）'}`,
      disabled: true,
    });
  }
  const sheetRef = React.useRef(null);
  const closeRef = React.useRef(null);
  const backTriggerRef = React.useRef(null);
  const backRef = React.useRef(null);
  const creditsOpen = pane === 'credits';
  const managingMusic = pane === 'sources';
  const managingFilm = pane === 'sites';
  const isManager = managingMusic || managingFilm;
  const isSubpane = pane !== 'settings';
  const setPane = (next, trigger) => {
    backTriggerRef.current = trigger.dataset.settingAction;
    onPaneChange(next);
  };

  React.useEffect(() => {
    const earlier = typeof document !== 'undefined' ? document.activeElement : null;
    return () => {
      if (earlier && earlier.isConnected && typeof earlier.focus === 'function') earlier.focus();
    };
  }, []);

  React.useEffect(() => {
    const sheet = sheetRef.current;
    sheet.scrollTop = 0;
    const trigger = backTriggerRef.current && sheet.querySelector(`[data-setting-action="${backTriggerRef.current}"]`);
    const target = isSubpane ? backRef.current : trigger || closeRef.current;
    target?.focus();
  }, [pane]);

  const onBackdrop = (event) => {
    if (event.target === event.currentTarget) onClose();
  };
  const leaveSubpane = () => {
    if (managingMusic && state.importOpen && !state.importBusy) player.openImport(false);
    onPaneChange('settings');
  };
  const onSheetKeyDown = (event) => {
    if (event.key === 'Escape' && isSubpane) {
      event.preventDefault();
      event.stopPropagation();
      leaveSubpane();
      return;
    }
    if (event.key !== 'Tab' || !sheetRef.current) return;
    const items = sheetRef.current.querySelectorAll('button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const versionLabel = `v${version || 'dev'}`;
  const section = (title, content) => h('div', { className: 'ac-settings-section' },
    h('div', { className: 'ac-settings-section-title' }, title),
    h('div', { className: 'ac-settings-group' }, content));

  const qualityRow = h('div', { className: 'ac-setting-row' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '音乐音质'),
      h('p', { className: 'ac-setting-desc' }, active ? '可选音质取决于当前音源。' : '导入音源后即可选择音质。')),
    h(Controls.Select, {
      className: 'ac-select-setting', value: qualityValue,
      options: qualities.map((item) => ({ value: item, label: QUALITY_LABELS[item] ?? item })),
      onChange: (next) => player.setQuality(next), ariaLabel: '音乐音质',
      title: qualities.length ? '音乐音质' : '当前音源未提供音质选项',
      disabled: qualities.length <= 1, align: 'right',
    }));

  const filmScopeRow = h('div', { className: 'ac-setting-row', 'data-setting-row': 'film-scope' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '影视搜索范围'),
      h('p', { className: 'ac-setting-desc' }, filmScopeValue === 'all' ? '搜索所有已启用且支持搜索的站点。' : '只搜索下方选中的站点。')),
    h(Controls.Select, {
      className: 'ac-select-setting', value: filmScopeValue,
      options: [{ value: 'site', label: '当前站点' }, { value: 'all', label: '全部启用站点' }],
      onChange: film.changeScope, ariaLabel: '影视搜索范围',
      title: '影视搜索范围',
      disabled: !filmSnapshot || !supportedSites.length, align: 'right',
    }));

  const filmSiteDesc = currentFilmSite?.supported
    ? '用于首页推荐和单站搜索。'
    : '当前站点暂不支持播放，请选择其他支持的站点。';
  const filmSiteRow = h('div', { className: 'ac-setting-row', 'data-setting-row': 'film-site' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '当前站点'),
      h('p', { className: 'ac-setting-desc' }, filmSiteDesc)),
    h(Controls.Select, {
      className: 'ac-select-setting', value: currentFilmSite?.id ?? '',
      options: filmSiteOptions,
      onChange: film.switchSiteById, ariaLabel: '当前影视站点',
      title: currentFilmSite ? `当前站点：${currentFilmSite.name}` : '还没有可用的影视站点',
      disabled: !filmSnapshot || filmSiteOptions.length <= 1, align: 'right',
    }));

  const returnRow = h('div', { className: 'ac-setting-row' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '悬浮播放器'),
      h('p', { className: 'ac-setting-desc' }, '离开音影院后仍可搜歌和控制播放。')),
    h('button', {
      className: 'ac-settings-switch',
      type: 'button',
      role: 'switch',
      'aria-checked': floatingReturnEnabled ? 'true' : 'false',
      'aria-label': '工作区悬浮播放器',
      title: '开启后，离开音影院时显示可拖动的悬浮播放器',
      onClick: () => {
        if (onFloatingReturnChange) onFloatingReturnChange(!floatingReturnEnabled);
      },
    }, h('span', { className: 'ac-settings-switch-track', 'aria-hidden': 'true' },
      h('span', { className: 'ac-settings-switch-knob' }))));

  const musicSourceBlock = h('div', { className: 'ac-setting-block', 'data-setting-block': 'music-sources' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '音源管理'),
      h('p', {
        className: 'ac-setting-desc ac-setting-source-name',
        title: active ? active.name : '',
      }, active ? active.name : '尚未导入音源')),
    h('div', { className: 'ac-setting-actions' },
      h('button', {
        className: 'ac-setting-btn', type: 'button', 'data-setting-action': 'import-source',
        onClick: (event) => { player.openImport(true); setPane('sources', event.currentTarget); },
      },
        h(Icon, { name: 'plus', size: 15 }),
        h('span', null, '导入音源')),
      h('button', {
        className: 'ac-setting-btn is-primary', type: 'button', 'data-setting-action': 'sources',
        onClick: (event) => { player.openImport(false); setPane('sources', event.currentTarget); },
      },
        h(Icon, { name: 'music', size: 15 }), h('span', null, '管理音源'))));

  const siteSummary = film.fatal ? '未能读取列表，仍可尝试导入。'
    : !filmSnapshot ? '正在读取站点，可直接导入。'
    : !filmSources.length ? '尚未导入站点，可从这里添加。'
    : !hasEnabledSite ? '暂无可用站点，请启用或导入站点。'
    : `已导入 ${filmSources.length} 个站点`;
  const filmSourceBlock = h('div', { className: 'ac-setting-block', 'data-setting-block': 'film-sites' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '站点管理'),
      h('p', { className: 'ac-setting-desc' }, siteSummary)),
    h('div', { className: 'ac-setting-actions' },
      h('button', {
        className: `ac-setting-btn${filmSources.length ? '' : ' is-primary'}`, type: 'button',
        'data-film-import': '', 'data-setting-action': 'import-site',
        onClick: (event) => { film.showImport(); setPane('sites', event.currentTarget); },
      }, h(Icon, { name: 'plus', size: 15 }), h('span', null, '导入站点')),
      h('button', {
        className: `ac-setting-btn${filmSources.length ? ' is-primary' : ''}`, type: 'button',
        'data-film-manage': '', 'data-setting-action': 'sites',
        onClick: (event) => {
          if (!filmSources.length) film.showImport();
          setPane('sites', event.currentTarget);
        },
      }, h(Icon, { name: 'server', size: 15 }), h('span', null, '管理站点'))));

  const creditsTrigger = h('button', {
    'data-setting-action': 'credits',
    className: 'ac-settings-credits-trigger',
    type: 'button',
    'data-open-credits': '',
    title: '查看开源致谢与许可证',
    onClick: (event) => setPane('credits', event.currentTarget),
  }, '开源致谢');
  const versionNode = h('span', { className: 'ac-settings-version' }, `音影院 ${versionLabel}`);
  const footerRight = creditsOpen
    ? versionNode
    : isManager ? null : h('div', { className: 'ac-settings-foot-links' }, creditsTrigger, versionNode);
  const footerNote = creditsOpen
    ? '点击项目主页或许可证全文，将在新窗口打开。'
    : isManager ? '' : '更改即时生效，偏好保存在本机。';
  const paneTitle = creditsOpen ? '开源致谢' : managingMusic ? '音源管理' : managingFilm ? '站点管理' : '设置';
  const paneSubtitle = creditsOpen
    ? '感谢开源社区 · 项目来源与许可'
    : isManager ? '' : '音乐与影视偏好';

  const filmError = film.fatal
    ? h('div', { className: 'ac-setting-row', role: 'alert' },
        h('div', { className: 'ac-setting-copy' },
          h('div', { className: 'ac-setting-label' }, '无法读取影视设置'),
          h('p', { className: 'ac-setting-desc' }, film.fatal)),
        h('button', { type: 'button', className: 'ac-setting-btn', onClick: film.retryLoad }, '重试'))
    : null;

  return h('div', { className: 'ac-settings-layer', 'data-settings-layer': '' },
    h('div', { className: 'ac-settings-backdrop', onClick: onBackdrop, 'aria-hidden': 'true' }),
    h('section', {
      className: `ac-settings-sheet${isManager ? ' is-manager' : ''}`,
      id: 'ac-settings-panel',
      ref: sheetRef,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'ac-settings-title',
      'data-settings-panel': '',
      'data-settings-surface': 'shared',
      'data-settings-pane': pane,
      onKeyDown: onSheetKeyDown,
    },
    h('div', { className: 'ac-settings-head' },
      h('div', { className: 'ac-settings-heading' },
        isSubpane
          ? h('button', {
            ref: backRef,
            className: 'ac-settings-close ac-settings-back',
            type: 'button',
            title: '返回设置',
            'aria-label': '返回设置',
            'data-close-settings-pane': '',
            'data-close-credits': creditsOpen ? '' : undefined,
            onClick: leaveSubpane,
          }, h(Icon, { name: 'arrowLeft', size: 18 }))
          : h('span', { className: 'ac-settings-mark', 'aria-hidden': 'true' }, h(Icon, { name: 'settings', size: 20 })),
        h('div', null,
          h('h2', { className: 'ac-settings-title', id: 'ac-settings-title' }, paneTitle),
          paneSubtitle ? h('p', { className: 'ac-settings-subtitle' }, paneSubtitle) : null)),
      h('button', {
        ref: closeRef,
        className: 'ac-settings-close',
        type: 'button',
        title: '关闭设置',
        'aria-label': '关闭设置',
        onClick: onClose,
      }, h(Icon, { name: 'close', size: 18 }))),
    h('div', { className: `ac-settings-body${creditsOpen ? ' ac-credits-view' : ''}${isManager ? ' ac-manager-view' : ''}` },
      creditsOpen
        ? h(Controls.OpenSourceCredits, { Icon })
        : managingMusic
          ? h(SourceManager, { player, rpc })
          : managingFilm
            ? h(React.Fragment, null, film.manager, filmError)
            : h(React.Fragment, null,
              section('音乐', h(React.Fragment, null, qualityRow, musicSourceBlock)),
              section('影视', h(React.Fragment, null,
                hasEnabledSite && filmScopeRow, hasEnabledSite && filmSiteRow, filmSourceBlock, filmError)),
              section('工作区', returnRow))),
    !isManager ? h('div', { className: 'ac-settings-foot' },
      footerNote ? h('span', { className: 'ac-settings-foot-note' }, footerNote) : null,
      footerRight) : null));
}

function MusicShell({ player, rpc, onOpenFilm, settingsOpen, onOpenSettings }) {
  const state = usePlayerTick(player);
  const snapshot = state.snapshot;
  const active = snapshot?.sources.find((item) => item.id === snapshot.activeSourceId);
  const providers = active?.providers ?? [];
  const view = state.view === 'sources' ? 'search' : state.view;
  const viewRef = React.useRef(null);
  React.useEffect(() => { if (viewRef.current) viewRef.current.scrollTop = 0; }, [view]);
  let viewNode;
  if (view === 'favorites') viewNode = h(FavoritesView, { player });
  else if (view === 'history') viewNode = h(HistoryView, { player });
  // 没有音源时，导入引导是搜索页的空态；打开设置后收起，避免管理面板背后残留另一份导入表单。
  else if (snapshot && !snapshot.sources.length) viewNode = settingsOpen ? null : h(MusicImport, { player });
  else viewNode = h(SearchView, { player, rpc });
  return h(React.Fragment, null,
    h('section', { className: 'ac-main', hidden: state.lyricsOpen },
      h(Controls.Toolbar, {
        Icon, view, onView: player.setView, onSwitch: onOpenFilm, settingsOpen, onOpenSettings,
        sourceName: active?.name, query: state.keyword, searching: state.searching,
        onQuery: (value, meta = {}) => {
          if (String(value ?? '').trim()) player.setView('search');
          player.setKeyword(value, { autoSearch: !meta.composing });
        },
        onSearch: () => { player.setView('search'); player.search(); },
        scopes: providers, scope: state.provider, onScope: player.setProvider,
      }),
      h('main', { className: 'ac-view', 'data-view': view, ref: viewRef }, viewNode),
      !state.lyricsOpen && h(PlayBar, { player })),
    state.lyricsOpen && h(LyricsOverlay, { player }),
    h(QueuePanel, { player }),
    !settingsOpen && snapshot && snapshot.sources.length ? h(ImportModal, { player }) : null,
  );
}

/** 歌单/影视共用的根组件：影视懒挂载，切过去时暂停音乐；回到音乐时影视组件卸载并清理播放器。 */
export function CinemaApp({ player, rpc, Hls, version = 'dev', prefs }) {
  usePlayerTick(player);
  const [filmOpen, setFilmOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [settingsPane, setSettingsPane] = React.useState('settings');
  const [pendingSwitch, setPendingSwitch] = React.useState(false);
  const [, refreshPrefs] = React.useReducer((n) => n + 1, 0);
  const rootRef = React.useRef(null);
  React.useEffect(() => prefs && prefs.subscribe ? prefs.subscribe(() => refreshPrefs()) : undefined, [prefs]);
  React.useEffect(() => { if (filmOpen) player.pause(); }, [filmOpen, player]);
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
  const switchingTitle = switchingTrack && switchingTrack.title ? switchingTrack.title : '';
  const switchToFilmMessage = switchingTitle
    ? `歌曲《${switchingTitle}》正在播放，切换到影视后将暂停播放，是否切换？`
    : '有歌曲正在播放，切换到影视后将暂停播放，是否切换？';
  const renderSettings = (film) => h(SettingsPanel, {
    onClose: closeSettings, player, rpc, version, floatingReturnEnabled, onFloatingReturnChange,
    pane: settingsPane, onPaneChange: setSettingsPane, film,
  });
  return h('div', { className: 'ac-root', ref: rootRef, 'data-version': version || 'dev', 'data-surface': filmOpen ? 'film' : 'music' },
    h('div', { className: 'ac-shell', tabIndex: -1, hidden: filmOpen }, h(MusicShell, {
      player, rpc, onOpenFilm: requestOpenFilm,
      settingsOpen, onOpenSettings: openSettings,
    })),
    filmOpen || settingsOpen ? h(FilmUI.FilmApp, {
      rpc, Hls, version, filmOpen, settingsOpen, settingsPane, renderSettings,
      onOpenSettings: openSettings, onMusic: () => { closeSettings(); setFilmOpen(false); },
    }) : null,
    h(Controls.ConfirmDialog, {
      open: pendingSwitch, title: '音乐正在播放', message: switchToFilmMessage,
      confirmText: '切换', cancelText: '取消',
      onConfirm: confirmSwitchToFilm, onCancel: cancelSwitch,
    }),
    h(Controls.MessageStack),
  );
}
