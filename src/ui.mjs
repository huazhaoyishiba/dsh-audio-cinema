// 音影院界面层（音乐）：React 组件实现，落雪音乐风格；无 JSX，用 React.createElement。
// 播放控制与状态仍由 src/player.mjs 的控制器负责（与框架无关），这里只订阅并渲染。
// 由构建脚本内联为工厂作用域模块：可使用 React、FilmUI（影视组件模块）。

const h = React.createElement;

const ICONS = {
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
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3"/><path d="M20 20v-4h-4"/>',
  loader: '<path d="M12 3a9 9 0 1 0 9 9" />',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M3 9.5h5M3 14.5h5M16 9.5h5M16 14.5h5"/>',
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

const VIEW_META = {
  search: { title: '搜索', sub: '发现你喜欢的音乐' },
  favorites: { title: '我的收藏', sub: '喜欢的歌都在这里' },
  history: { title: '最近播放', sub: '最近听过的歌曲' },
  sources: { title: '音源管理', sub: '导入配置或地址，切换当前使用的音源' },
};

const HOT_WORDS = ['周杰伦', '古典钢琴', '民谣', 'Lo-fi', '爵士', '电影原声'];
const QUALITY_LABELS = { '128k': '标准 128k', '320k': '高品质 320K', flac: '无损 FLAC', flac24bit: 'Hi-Res 24bit' };
const MODE_LABELS = { list: ['列表循环', 'loop'], single: ['单曲循环', 'single'], shuffle: ['随机播放', 'shuffle'] };
const SOURCES_INTRO = '音源决定歌曲从哪来。音影院不自带音源：导入落雪音乐自定义源脚本（.js，地址或内容），或声明式 audiocinema-source JSON 配置。LX 脚本在隔离 Worker 中运行，只用于解析播放地址；搜索由插件自带的酷我 / 酷狗 / QQ / 网易云 / 咪咕曲库接口完成。落雪脚本能否播放取决于脚本自己依赖的解析服务，失效时请更换脚本。导入后的音源只保存在本机。';

/** 订阅播放器控制器：任意 emit 都会触发重渲染。 */
function usePlayerTick(player) {
  const [, tick] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => player.subscribe(() => tick()), [player]);
  return player.state;
}

function providerLabel(player, track) {
  const active = player.state.snapshot?.sources.find((item) => item.id === track.sourceId);
  const found = active?.providers.find((item) => item.id === track.provider);
  return found?.name ?? (track.provider || '');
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

function EmptyState({ icon, title, desc, action }) {
  return h('div', { className: 'ac-empty' },
    h('div', { className: 'ac-empty-icon' }, h(Icon, { name: icon, size: 34 })),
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
  const badge = providerLabel(player, track);
  const activate = () => { if (variant === 'queue') player.playAt(index); else player.playList(list, index); };
  const onKeyDown = (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } };
  return h('div', { className: `ac-row${isCurrent ? ' is-current' : ''}${variant === 'queue' ? ' ac-queue-row' : ''}`, 'data-index': String(index), role: 'button', tabIndex: 0, onClick: activate, onKeyDown },
    h('div', { className: 'ac-row-index' }, playing
      ? h('span', { className: 'ac-eq', 'aria-label': '正在播放' }, h('i'), h('i'), h('i'))
      : (isCurrent ? h(Icon, { name: 'volume', size: 16 }) : String(index + 1))),
    h(TrackCover, { track, small: true }),
    h('div', { className: 'ac-row-main' }, h('div', { className: 'ac-row-title' }, track.title), h('div', { className: 'ac-row-sub' }, track.artist || '未知歌手')),
    h('div', { className: 'ac-row-album' }, track.album || '—'),
    badge ? h('span', { className: 'ac-tag' }, badge) : null,
    h('div', { className: 'ac-row-duration' }, track.duration ? fmtTime(track.duration) : '--:--'),
    h('button', { className: `ac-icon-btn ac-like${liked ? ' is-liked' : ''}`, type: 'button', title: liked ? '取消收藏' : '收藏', 'aria-label': liked ? '取消收藏' : '收藏', onClick: (event) => { event.stopPropagation(); player.toggleFavorite(track); } }, h(Icon, { name: liked ? 'heartFilled' : 'heart', size: 17 })),
    onRemove ? h('button', { className: 'ac-icon-btn ac-queue-remove', type: 'button', title: '从队列移除', 'aria-label': '从队列移除', onClick: (event) => { event.stopPropagation(); onRemove(); } }, h(Icon, { name: 'close', size: 14 })) : null,
  );
}

function SearchView({ player }) {
  const state = player.state;
  const snapshot = state.snapshot;
  if (!snapshot) {
    return h('div', { className: 'ac-empty' },
      h('div', { className: 'ac-empty-icon is-spinning' }, h(Icon, { name: 'loader', size: 30 })),
      h('div', { className: 'ac-empty-title' }, state.error || '正在连接音源服务…'),
      state.error ? h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => location.reload() }, h('span', null, '重新加载')) : null);
  }
  const active = snapshot.sources.find((item) => item.id === snapshot.activeSourceId);
  if (!active) {
    return h(EmptyState, { icon: 'database', title: '还没有可用的音源', desc: '音影院不再内置音源。请先导入落雪音乐自定义源脚本（.js，地址或内容），或 audiocinema-source JSON 配置，然后就可以搜索和播放了。', action: h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => player.openImport(true) }, h(Icon, { name: 'plus', size: 16 }), h('span', null, '导入音源')) });
  }
  if (!state.resultKeyword && !state.searching) {
    return h(EmptyState, { icon: 'search', title: '想听点什么？', desc: '输入歌名、歌手或专辑，回车即可搜索；也可以在「音源管理」里导入更多音源。', action: h('div', { className: 'ac-chips' }, HOT_WORDS.map((word) => h('button', { key: word, className: 'ac-chip', type: 'button', onClick: () => { player.setKeyword(word); player.search(); } }, word))) });
  }
  if (state.searching && state.result.length === 0) {
    return h('div', { className: 'ac-loading' }, h('span', { className: 'ac-spinner' }), h('span', null, `正在搜索 “${state.keyword.trim() || state.resultKeyword}”…`));
  }
  if (state.searchError && state.result.length === 0) {
    return h(EmptyState, { icon: 'refresh', title: '搜索失败', desc: state.searchError, action: h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => player.search() }, '重试') });
  }
  if (state.result.length === 0) {
    return h(EmptyState, { icon: 'search', title: '没有找到相关歌曲', desc: '换个关键词，或切换搜索平台后再试。', action: h('button', { className: 'ac-btn ac-btn-ghost', type: 'button', onClick: () => player.search() }, '重新搜索') });
  }
  return h(React.Fragment, null,
    h('div', { className: 'ac-list-head' },
      h('span', null, `“${state.resultKeyword}” 的搜索结果`),
      h('span', { className: 'ac-list-count' }, `${state.result.length} 首${state.resultHasMore ? '+' : ''}`)),
    state.searchError ? h('div', { className: 'ac-inline-error' }, state.searchError) : null,
    h('div', { className: 'ac-list' }, state.result.map((track, index) => h(TrackRow, { key: `${player.keyOf(track)}:${index}`, player, track, index, list: state.result, variant: 'search' }))),
    state.resultHasMore ? h('div', { className: 'ac-more' }, h('button', { className: 'ac-btn ac-btn-ghost', type: 'button', disabled: state.searching, onClick: () => player.search({ append: true }) }, state.searching ? '加载中…' : '加载更多')) : null,
  );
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
    h('div', { className: 'ac-list' }, history.map((track, index) => h(TrackRow, { key: `${player.keyOf(track)}:${index}`, player, track, index, list: history, variant: 'history' }))),
  );
}

function SourcesView({ player }) {
  const state = player.state;
  const snapshot = state.snapshot;
  if (!snapshot) return null;
  const importButton = h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => player.openImport(true) }, h(Icon, { name: 'plus', size: 16 }), h('span', null, '导入音源'));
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
  return h(React.Fragment, null,
    h('div', { className: 'ac-sources-top' },
      h('div', { className: 'ac-sources-intro' }, h('h2', null, '音源管理'), h('p', null, SOURCES_INTRO)),
      importButton),
    snapshot.sources.length
      ? h('div', { className: 'ac-source-grid' }, cards)
      : h(EmptyState, { icon: 'database', title: '还没有音源', desc: '导入落雪音乐自定义源脚本（.js）或 audiocinema-source JSON 配置后，音源会列在这里。', action: importButton }),
  );
}

function PlayBar({ player }) {
  const state = player.state;
  const track = player.currentTrack();
  const playing = state.status === 'playing';
  const resolving = state.status === 'resolving';
  const duration = state.duration || 0;
  const [drag, setDrag] = React.useState(null);
  const dragRef = React.useRef(null);
  React.useEffect(() => { if (!state.queue.length) { dragRef.current = null; setDrag(null); } }, [state.queue.length]);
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
  const nowText = track?.title ? (state.status === 'error' ? (state.error || '播放失败') : fmtTime(state.position)) : '0:00';
  return h('footer', { className: `ac-playbar${playing ? ' is-playing' : ''}${state.status === 'error' ? ' is-error' : ''}` },
    h('div', { className: 'ac-bar-left' },
      h(TrackCover, { track }),
      h('div', { className: 'ac-bar-meta' },
        h('div', { className: 'ac-bar-title', title: track ? track.title : '' }, track ? track.title : '还没有播放歌曲'),
        h('div', { className: 'ac-bar-artist' }, track ? (track.artist || '未知歌手') : '从搜索、收藏或历史中选一首开始'))),
    h('div', { className: 'ac-bar-center' },
      h('div', { className: 'ac-controls' },
        h('button', { className: 'ac-ctl', type: 'button', title: '上一首', 'aria-label': '上一首', disabled: !track, onClick: () => player.prev() }, h(Icon, { name: 'prev', size: 22 })),
        h('button', { className: `ac-ctl ac-ctl-play${resolving ? ' is-loading' : ''}`, type: 'button', title: playTitle, 'aria-label': playTitle, disabled: !track && state.status !== 'playing', onClick: () => player.togglePlay() }, h(Icon, { name: resolving ? 'loader' : playing ? 'pause' : 'play', size: 24 })),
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
      h('button', { className: 'ac-ctl ac-ctl-small', type: 'button', title: state.muted ? '取消静音' : '静音', 'aria-label': state.muted ? '取消静音' : '静音', onClick: () => player.toggleMute() }, h(Icon, { name: state.muted || state.volume === 0 ? 'mute' : 'volume', size: 20 })),
      h('input', { className: 'ac-volume', type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': '音量', value: volValue, style: { '--fill': `${volValue * 100}%` }, onChange: (event) => player.setVolume(Number(event.target.value)) }),
      h('button', { className: `ac-ctl ac-ctl-small${state.lyricsOpen || playing ? ' is-on' : ''}${state.lyricsOpen ? ' is-lit' : ''}`, type: 'button', title: '歌词', 'aria-label': '歌词', onClick: () => player.toggleLyrics() }, h(Icon, { name: 'lyrics', size: 20 })),
      h('button', { className: `ac-ctl ac-ctl-small${state.queueOpen ? ' is-lit' : ''}`, type: 'button', title: '播放队列', 'aria-label': '播放队列', onClick: () => player.toggleQueue() }, h(Icon, { name: 'queue', size: 20 }))),
  );
}

function LyricsOverlay({ player }) {
  const state = player.state;
  const track = player.currentTrack();
  const coverUrl = track?.cover || '';
  const playing = state.status === 'playing';
  const [coverFailed, setCoverFailed] = React.useState(false);
  React.useEffect(() => setCoverFailed(false), [coverUrl]);
  const listRef = React.useRef(null);
  const current = state.lyrics.current;
  const lineSig = state.lyrics.lines.map((line) => line.text).join('\n');
  React.useEffect(() => {
    if (!state.lyricsOpen) return;
    const box = listRef.current;
    if (!box) return;
    const active = box.children[current];
    if (active && typeof active.scrollIntoView === 'function') {
      try { active.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { active.scrollIntoView(); }
    }
  }, [state.lyricsOpen, current, lineSig, state.lyrics.loading, state.lyrics.error]);
  const showCover = !!coverUrl && !coverFailed;
  const lyricBgStyle = coverUrl ? { backgroundImage: `url("${coverUrl.replace(/"/g, '%22')}")` } : undefined;
  let linesNode;
  if (state.lyrics.loading) {
    linesNode = h('div', { className: 'ac-lyric-hint' }, h('span', { className: 'ac-spinner ac-spinner-light' }), h('span', null, '正在加载歌词…'));
  } else if (!state.lyrics.lines.length) {
    linesNode = h('div', { className: 'ac-lyric-hint' }, state.lyrics.error || '暂无歌词，静静听歌吧');
  } else {
    linesNode = state.lyrics.lines.map((line, index) => h('div', { key: index, className: `ac-lyric-line${index === current ? ' is-current' : ''}${index < current ? ' is-past' : ''}`, role: 'listitem', 'data-index': String(index) }, line.text));
  }
  return h('div', { className: 'ac-lyrics-overlay', hidden: !state.lyricsOpen },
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

function ImportModal({ player }) {
  const state = player.state;
  const [url, setUrl] = React.useState('');
  const [text, setText] = React.useState('');
  const [localError, setLocalError] = React.useState('');
  const fileRef = React.useRef(null);
  const error = localError || state.importError;
  React.useEffect(() => { if (!state.importOpen) setLocalError(''); }, [state.importOpen]);
  const submit = async (payload) => {
    const ok = await player.importSource(payload);
    if (ok) { setUrl(''); setText(''); setLocalError(''); if (fileRef.current) fileRef.current.value = ''; }
  };
  const onFile = (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 512 * 1024) { setLocalError('文件过大（上限 512 KB）'); return; }
    const reader = new FileReader();
    reader.onload = () => { setText(String(reader.result ?? '')); setLocalError(''); };
    reader.onerror = () => setLocalError('读取文件失败');
    reader.readAsText(file);
  };
  const onBackdrop = (event) => { if (event.target === event.currentTarget && !state.importBusy) player.openImport(false); };
  return h('div', { className: `ac-modal-backdrop${state.importBusy ? ' is-busy' : ''}`, hidden: !state.importOpen, onMouseDown: onBackdrop },
    h('div', { className: 'ac-modal', role: 'dialog', 'aria-label': '导入音源' },
      h('div', { className: 'ac-modal-head' },
        h('div', null,
          h('h3', null, '导入音源'),
          h('p', { className: 'ac-modal-desc' }, '支持落雪音乐自定义源脚本（.js，在线地址或脚本内容）：插件用自带曲库搜索，由脚本解析播放地址。也支持 audiocinema-source JSON 配置（直连接口）。导入后可随时移除。')),
        h('button', { className: 'ac-icon-btn', type: 'button', title: '关闭', 'aria-label': '关闭导入窗口', onClick: () => { if (!state.importBusy) player.openImport(false); } }, h(Icon, { name: 'close', size: 20 }))),
      h('div', { className: 'ac-import-section' },
        h('div', { className: 'ac-import-label' }, h(Icon, { name: 'link', size: 16 }), h('span', null, '音源地址')),
        h('div', { className: 'ac-import-row' },
          h('input', { className: 'ac-input', type: 'url', placeholder: '落雪音源脚本地址（.js）或音源配置地址（.json）', autoComplete: 'off', spellCheck: false, value: url, onChange: (event) => setUrl(event.target.value) }),
          h('button', { className: 'ac-btn ac-btn-primary', type: 'button', disabled: state.importBusy, onClick: () => submit({ url }) }, h(Icon, { name: 'link', size: 16 }), h('span', null, '从地址导入')))),
      h('div', { className: 'ac-import-sep' }, '或者'),
      h('div', { className: 'ac-import-section' },
        h('div', { className: 'ac-import-label' },
          h(Icon, { name: 'upload', size: 16 }), h('span', null, '脚本或配置内容'),
          h('label', { className: 'ac-btn ac-btn-ghost ac-file-label' }, h(Icon, { name: 'upload', size: 16 }), h('span', null, '选择 JSON / JS 文件'), h('input', { ref: fileRef, className: 'ac-file', type: 'file', accept: '.json,.js,application/json,text/javascript,application/javascript', onChange: onFile }))),
        h('textarea', { className: 'ac-textarea', placeholder: '粘贴落雪音乐自定义源脚本内容，或 audiocinema-source JSON 配置…', spellCheck: false, rows: 7, value: text, onChange: (event) => setText(event.target.value) }),
        h('div', { className: 'ac-import-actions' },
          h('span', null, state.importBusy ? '正在导入…' : ''),
          h('button', { className: 'ac-btn ac-btn-primary', type: 'button', disabled: state.importBusy, onClick: () => submit({ text }) }, h(Icon, { name: 'check', size: 16 }), h('span', null, '导入内容')))),
      h('div', { className: 'ac-import-error', hidden: !error, role: 'alert' }, error || '')),
  );
}

/** 底部状态卡只展示音源的短名称：去掉末尾的来源说明括号，完整名称保留在 title 里。 */
function shortSourceName(name) {
  const text = String(name || '').trim();
  if (!text) return '';
  const stripped = text.replace(/\s*[（(][^（）()]*[）)]\s*$/u, '').trim();
  return stripped || text;
}

/** 音乐与影视共用的设置面板：播放偏好与工作区偏好集中在这里，不再占用各自主区工具栏。 */
function SettingsPanel({
  open,
  onClose,
  player,
  version,
  floatingReturnEnabled,
  onFloatingReturnChange,
  onManageSources,
  onImportSource,
}) {
  const state = usePlayerTick(player);
  const snapshot = state.snapshot;
  const active = snapshot?.sources.find((item) => item.id === snapshot.activeSourceId) ?? null;
  const qualities = active?.qualitys ?? [];
  const currentQuality = snapshot?.settings?.quality ?? '';
  const qualityValue = qualities.includes(currentQuality) ? currentQuality : (qualities[0] ?? '');
  const sheetRef = React.useRef(null);
  const closeRef = React.useRef(null);

  React.useEffect(() => {
    if (!open) return undefined;
    const earlier = typeof document !== 'undefined' ? document.activeElement : null;
    const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => {
      if (closeRef.current) closeRef.current.focus();
    }) : null;
    return () => {
      if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
      if (earlier && earlier.isConnected && typeof earlier.focus === 'function') earlier.focus();
    };
  }, [open]);

  const onBackdrop = (event) => {
    if (event.target === event.currentTarget) onClose();
  };
  const onSheetKeyDown = (event) => {
    if (event.key !== 'Tab' || !sheetRef.current) return;
    const items = sheetRef.current.querySelectorAll('button:not([disabled]), select:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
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

  const qualityOptions = qualities.length
    ? qualities.map((item) => h('option', { key: item, value: item }, QUALITY_LABELS[item] ?? item))
    : [h('option', { key: 'none', value: '' }, '暂无可用音质')];
  const versionLabel = `v${version || 'dev'}`;
  const section = (title, content) => h('div', { className: 'ac-settings-section' },
    h('div', { className: 'ac-settings-section-title' }, title),
    h('div', { className: 'ac-settings-group' }, content));

  const qualityRow = h('div', { className: 'ac-setting-row' },
    h('div', { className: 'ac-setting-copy' },
      h('label', { className: 'ac-setting-label', htmlFor: 'ac-setting-quality' }, '音乐音质'),
      h('p', { className: 'ac-setting-desc' }, '在线播放时优先请求的音质，以当前音源支持为准。')),
    h('div', { className: 'ac-setting-select' },
      h('select', {
        id: 'ac-setting-quality',
        className: 'ac-setting-select-input',
        'aria-label': '音乐音质',
        title: qualities.length ? '音乐音质' : '当前音源未提供音质选项',
        value: qualityValue,
        disabled: qualities.length <= 1,
        onChange: (event) => player.setQuality(event.target.value),
      }, qualityOptions),
      h(Icon, { name: 'chevronDown', size: 14 })));

  const returnRow = h('div', { className: 'ac-setting-row' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '悬浮返回'),
      h('p', { className: 'ac-setting-desc' }, '离开音影院后，在右下角保留返回入口。')),
    h('button', {
      className: 'ac-settings-switch',
      type: 'button',
      role: 'switch',
      'aria-checked': floatingReturnEnabled ? 'true' : 'false',
      'aria-label': '工作区悬浮返回按钮',
      title: '开启后，离开音影院时在右下角显示返回入口',
      onClick: () => {
        if (onFloatingReturnChange) onFloatingReturnChange(!floatingReturnEnabled);
      },
    }, h('span', { className: 'ac-settings-switch-track', 'aria-hidden': 'true' },
      h('span', { className: 'ac-settings-switch-knob' }))));

  const sourceBlock = h('div', { className: 'ac-setting-block' },
    h('div', { className: 'ac-setting-copy' },
      h('div', { className: 'ac-setting-label' }, '音源管理'),
      h('p', {
        className: 'ac-setting-desc ac-setting-source-name',
        title: active ? active.name : '',
      }, active ? active.name : '尚未导入音源，导入后才能搜索和播放。')),
    h('div', { className: 'ac-setting-actions' },
      h('button', { className: 'ac-setting-btn', type: 'button', onClick: onImportSource },
        h(Icon, { name: 'plus', size: 15 }),
        h('span', null, '导入音源')),
      h('button', { className: 'ac-setting-btn is-primary', type: 'button', onClick: onManageSources },
        h('span', null, '管理音源'))));

  return h('div', { className: 'ac-settings-layer', hidden: !open, 'data-settings-layer': '' },
    h('div', { className: 'ac-settings-backdrop', onClick: onBackdrop, 'aria-hidden': 'true' }),
    h('section', {
      className: 'ac-settings-sheet',
      id: 'ac-settings-panel',
      ref: sheetRef,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'ac-settings-title',
      'data-settings-panel': '',
      onKeyDown: onSheetKeyDown,
    },
    h('div', { className: 'ac-settings-head' },
      h('div', { className: 'ac-settings-heading' },
        h('span', { className: 'ac-settings-mark', 'aria-hidden': 'true' }, h(Icon, { name: 'settings', size: 20 })),
        h('div', null,
          h('h2', { className: 'ac-settings-title', id: 'ac-settings-title' }, '设置'),
          h('p', { className: 'ac-settings-subtitle' }, '音影院偏好 · 更改即时生效'))),
      h('button', {
        ref: closeRef,
        className: 'ac-settings-close',
        type: 'button',
        title: '关闭设置',
        'aria-label': '关闭设置',
        onClick: onClose,
      }, h(Icon, { name: 'close', size: 18 }))),
    h('div', { className: 'ac-settings-body' },
      section('播放', qualityRow),
      section('工作区', returnRow),
      section('音源', sourceBlock)),
    h('div', { className: 'ac-settings-foot' },
      h('span', null, '更改即时生效，偏好保存在本机。'),
      h('span', { className: 'ac-settings-version' }, `音影院 ${versionLabel}`))));
}

function MusicShell({ player, onOpenFilm, version, settingsOpen, onOpenSettings }) {
  const state = usePlayerTick(player);
  const versionLabel = `v${version || 'dev'}`;
  const snapshot = state.snapshot;
  const active = snapshot?.sources.find((item) => item.id === snapshot.activeSourceId) ?? null;
  const metaInfo = VIEW_META[state.view] ?? VIEW_META.search;
  const subText = state.view === 'search'
    ? (active ? `当前音源：${active.name}` : '还没有可用的音源，先导入一个吧')
    : state.view === 'sources' ? metaInfo.sub : `${metaInfo.sub} · ${state.view === 'favorites' ? (snapshot?.favorites.length ?? 0) : (snapshot?.history.length ?? 0)} 首`;
  const providers = active?.providers ?? [];
  const viewRef = React.useRef(null);
  React.useEffect(() => { if (viewRef.current) viewRef.current.scrollTop = 0; }, [state.view]);
  const navDefs = [['search', '搜索', 'search'], ['favorites', '收藏', 'heart'], ['history', '历史', 'history'], ['sources', '音源', 'database']];
  const submitSearch = (event) => { event.preventDefault(); player.setView('search'); player.search(); };
  let viewNode;
  if (state.view === 'favorites') viewNode = h(FavoritesView, { player });
  else if (state.view === 'history') viewNode = h(HistoryView, { player });
  else if (state.view === 'sources') viewNode = h(SourcesView, { player });
  else viewNode = h(SearchView, { player });
  return h(React.Fragment, null,
    h('aside', { className: 'ac-aside' },
      h('div', { className: 'ac-brand' },
        h('div', { className: 'ac-brand-logo', 'aria-hidden': 'true' }, h(Icon, { name: 'music', size: 20 })),
        h('span', { className: 'ac-brand-name' }, '音影院'),
        h('span', { className: 'ac-version', title: `音影院 ${versionLabel}`, 'aria-label': `版本 ${versionLabel}` }, versionLabel)),
      h('nav', { className: 'ac-nav', 'aria-label': '音影院导航' },
        h('span', { className: 'ac-nav-caption', 'aria-hidden': 'true' }, '音乐库'),
        navDefs.map(([view, label, icon]) => h('button', { key: view, className: `ac-nav-btn${state.view === view ? ' is-active' : ''}`, type: 'button', title: label, 'data-nav': view, 'aria-current': state.view === view ? 'page' : undefined, onClick: () => player.setView(view) }, h(Icon, { name: icon, size: 21 }), h('span', { className: 'ac-nav-label' }, label)))),
      h('div', { className: 'ac-mode' },
        h('button', { className: 'ac-nav-btn ac-film-entry', type: 'button', title: '切换到影视', 'aria-label': '切换到影视', 'data-nav': 'film', onClick: onOpenFilm }, h(Icon, { name: 'film', size: 18 }), h('span', { className: 'ac-nav-label' }, '影视'))),
      h('div', { className: 'ac-aside-foot' },
        h('button', {
          className: `ac-nav-btn ac-settings-trigger${settingsOpen ? ' is-active' : ''}`, type: 'button', title: '设置', 'aria-label': '打开设置',
          'aria-haspopup': 'dialog', 'aria-expanded': settingsOpen ? 'true' : 'false', 'aria-controls': 'ac-settings-panel',
          'data-settings-trigger': 'music', onClick: onOpenSettings,
        }, h(Icon, { name: 'settings', size: 19 }), h('span', { className: 'ac-nav-label' }, '设置')),
        h('div', { className: 'ac-aside-source', title: active ? `当前音源：${active.name}` : '尚未选择音源' },
          h('span', { className: 'ac-aside-sourcehead' }, h('span', { className: 'ac-source-dot' }), h('span', null, '当前音源')),
          h('span', { className: 'ac-aside-source-name' }, active ? shortSourceName(active.name) : '未选择音源')))),
    h('section', { className: 'ac-main' },
      h('header', { className: 'ac-toolbar' },
        h('div', { className: 'ac-title' }, h('h1', { className: 'ac-title-main' }, metaInfo.title), h('p', { className: 'ac-title-sub' }, subText)),
        h('form', { className: `ac-search-form${state.searching ? ' is-busy' : ''}`, onSubmit: submitSearch },
          h('input', { className: 'ac-search-input', type: 'search', placeholder: '搜索歌曲、歌手或专辑…', autoComplete: 'off', spellCheck: false, 'aria-label': '搜索歌曲', value: state.keyword, onChange: (event) => player.setKeyword(event.target.value) }),
          h('div', { className: 'ac-search-scope', hidden: providers.length === 0 },
            h('select', { className: 'ac-select ac-provider-select', title: '搜索平台', 'aria-label': '搜索平台', value: state.provider, disabled: providers.length <= 1, onChange: (event) => player.setProvider(event.target.value) }, providers.map((item) => h('option', { key: item.id, value: item.id }, item.name))),
            h(Icon, { name: 'chevronDown', size: 14 })),
          h('button', { className: 'ac-btn ac-btn-primary ac-search-submit', type: 'submit', title: '搜索', disabled: state.searching }, h(Icon, { name: 'search', size: 18 }), h('span', null, '搜索')))),
      h('main', { className: 'ac-view', 'data-view': state.view, ref: viewRef }, viewNode),
      h(PlayBar, { player })),
    h(LyricsOverlay, { player }),
    h(QueuePanel, { player }),
    h(ImportModal, { player }),
    h('div', { className: 'ac-toasts', role: 'status', 'aria-live': 'polite' }, state.toasts.map((item) => h('div', { key: item.id, className: `ac-toast${item.kind === 'error' ? ' is-error' : ''}` }, item.text))),
  );
}

/** 歌单/影视共用的根组件：影视懒挂载，切过去时暂停音乐；回到音乐时影视组件卸载并清理播放器。 */
export function CinemaApp({ player, rpc, Hls, version = 'dev', prefs }) {
  usePlayerTick(player);
  const [filmOpen, setFilmOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [, refreshPrefs] = React.useReducer((n) => n + 1, 0);
  const rootRef = React.useRef(null);
  React.useEffect(() => prefs && prefs.subscribe ? prefs.subscribe(() => refreshPrefs()) : undefined, [prefs]);
  React.useEffect(() => { if (filmOpen) player.pause(); }, [filmOpen, player]);
  React.useEffect(() => {
    const onKey = (event) => {
      const target = event.target;
      const typing = target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
      if (event.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (filmOpen) return;
        else if (player.state.importOpen && !player.state.importBusy) player.openImport(false);
        else if (player.state.queueOpen) player.toggleQueue(false);
        else if (player.state.lyricsOpen) player.toggleLyrics(false);
        return;
      }
      if (filmOpen || settingsOpen) return;
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.code === 'Space' && (target === document.body || (rootRef.current && rootRef.current.contains(target)))) {
        event.preventDefault();
        player.togglePlay();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [player, filmOpen, settingsOpen]);
  const floatingReturnEnabled = prefs ? prefs.enabled : true;
  const onFloatingReturnChange = prefs && prefs.setEnabled ? (value) => prefs.setEnabled(value) : undefined;
  const openSettings = () => setSettingsOpen(true);
  const closeSettings = () => setSettingsOpen(false);
  const backToMusicFromSettings = () => { setSettingsOpen(false); setFilmOpen(false); };
  const manageSourcesFromSettings = () => { backToMusicFromSettings(); player.setView('sources'); };
  const importSourceFromSettings = () => { backToMusicFromSettings(); player.openImport(true); };
  const film = filmOpen && typeof FilmUI !== 'undefined' && FilmUI && typeof FilmUI.FilmApp === 'function'
    ? h(FilmUI.FilmApp, {
      rpc, Hls, version, onMusic: () => setFilmOpen(false),
      settingsOpen, onOpenSettings: openSettings,
    })
    : null;
  return h('div', { className: 'ac-root', ref: rootRef, 'data-version': version || 'dev', 'data-surface': filmOpen ? 'film' : 'music' },
    h('div', { className: 'ac-shell', tabIndex: -1, hidden: filmOpen }, h(MusicShell, {
      player, version, onOpenFilm: () => setFilmOpen(true),
      settingsOpen, onOpenSettings: openSettings,
    })),
    h('div', { className: 'ac-film-host', hidden: !filmOpen }, film),
    h(SettingsPanel, {
      open: settingsOpen, onClose: closeSettings, player, version,
      floatingReturnEnabled, onFloatingReturnChange,
      onManageSources: manageSourcesFromSettings, onImportSource: importSourceFromSettings,
    }),
  );
}
