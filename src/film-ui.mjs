// 影视模块界面（React）：偏 zyfun 的深色影院风格，沿用 film.css 的 af-* 类名。
// 播放控制器、HLS 生命周期、历史进度逻辑与原 DOM 版一致，只把渲染和事件绑定换成组件。
const h = React.createElement;

const AF_ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  heart: '<path d="M12 20s-7-4.35-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.65 12 20 12 20z"/>',
  heartFilled: '<path fill="currentColor" stroke="none" d="M12 20s-7-4.35-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.65 12 20 12 20z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v7c0 1.66 3.13 3 7 3s7-1.34 7-3V5"/><path d="M5 12v7c0 1.66 3.13 3 7 3s7-1.34 7-3v-7"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7.5 4v16"/><path d="M16.5 4v16"/><path d="M3 9h4.5"/><path d="M3 15h4.5"/><path d="M16.5 9H21"/><path d="M16.5 15H21"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  download: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3"/><path d="M20 20v-4h-4"/>',
  play: '<path fill="currentColor" stroke="none" d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/>',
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
  server: '<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/><path d="M7 7.5h.01"/><path d="M7 16.5h.01"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.4 3.8 5.2 3.8 8.5s-1.3 6.1-3.8 8.5c-2.5-2.4-3.8-5.2-3.8-8.5S9.5 5.9 12 3.5z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 7.8h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
};

const SEARCH_SCOPES = [{ id: 'site', name: '当前站点' }, { id: 'all', name: '全部启用站点' }];
const EMPTY_SNAPSHOT = { sources: [], history: [], favorites: [], settings: { scope: 'site', currentSiteId: null }, limits: {} };

/** 合并影视搜索下一页结果：同一站点按影片 ID 去重追加，其它站点保持不变。 */
function mergeFilmSearchResult(prev, next, nextPage) {
  if (!prev) return next;
  const nextGroups = Array.isArray(next?.groups) ? next.groups : [];
  const bySite = new Map(nextGroups.map((group) => [String(group.siteId ?? ''), group]));
  const seenSites = new Set();
  const groups = (Array.isArray(prev.groups) ? prev.groups : []).map((group) => {
    const key = String(group.siteId ?? '');
    seenSites.add(key);
    const incoming = bySite.get(key);
    if (!incoming) return { ...group, hasMore: false };
    if (!incoming.ok) return { ...group, hasMore: false, error: incoming.error || group.error };
    const seen = new Set((group.items || []).map((item) => String(item.id)));
    const items = [
      ...(group.items || []),
      ...((incoming.items || []).filter((item) => !seen.has(String(item.id)))),
    ];
    return { ...group, ...incoming, items, hasMore: !!incoming.hasMore, page: incoming.page ?? group.page };
  });
  for (const group of nextGroups) {
    if (!seenSites.has(String(group.siteId ?? ''))) groups.push(group);
  }
  return {
    ...prev, ...next, groups,
    total: groups.reduce((sum, group) => sum + ((group.items && group.items.length) || 0), 0),
    page: Number(next?.page) || nextPage,
  };
}

function AfIcon({ name, size = 18 }) {
  const glyph = AF_ICONS[name] ?? '';
  const html = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph}</svg>`;
  return h('span', { className: 'af-icon', style: { width: size, height: size }, dangerouslySetInnerHTML: { __html: html } });
}

function afErr(error) {
  if (error && typeof error.message === 'string' && error.message) return error.message;
  return String(error ?? '未知错误');
}

function fmtClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${minutes}:${String(secs).padStart(2, '0')}`;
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
    kind === 'loading' ? h('span', { className: 'af-spinner' }) : h('div', { className: 'af-state-icon' }, h(AfIcon, { name: 'film', size: 30 })),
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

/** 影视界面根组件。rpc 为宿主远程调用，Hls 为内联的 hls.js 构造器。 */
/** 首页/分类网格里的影片卡片；memo 化，追加下一页时已有卡片不重渲染（避免图片和文字闪动）。 */
const FilmCard = React.memo(function FilmCard({ item, onOpen }) {
  return h('button', {
    type: 'button', className: 'af-card', title: item.name,
    onClick: () => onOpen && onOpen(item),
  },
  h(Poster, { url: item.poster, extra: item.remarks ? 'has-remarks' : '' }),
  item.remarks ? h('span', { className: 'af-remarks' }, item.remarks) : null,
  h('span', { className: 'af-card-title' }, item.name),
  h('span', { className: 'af-card-meta' }, [item.year, item.category].filter(Boolean).join(' · ') || '影片'));
});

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
      ? h('span', { className: 'af-more-loading' }, h('span', { className: 'af-spinner' }), h('span', null, '正在加载更多…'))
      : h('span', { className: 'af-more-hint' }, '继续向下滚动加载更多'));
}

/** 影视首页主分类标签栏；memo 化，切换子分类或刷新列表时不重渲染。 */
const FilmTopTabs = React.memo(function FilmTopTabs({ topCategories, parentId, recommendActive, onSelectRecommend, onSelectTop }) {
  return h('div', { className: 'af-cat-tabs', role: 'group', 'aria-label': '影视分类' },
    h('button', {
      type: 'button', className: `af-cat-tab${recommendActive ? ' is-active' : ''}`,
      onClick: onSelectRecommend,
    }, '推荐'),
    topCategories.map((c) => h('button', {
      key: c.id, type: 'button', className: `af-cat-tab${String(parentId) === String(c.id) ? ' is-active' : ''}`,
      onClick: () => onSelectTop(c),
    }, c.name)));
});

/** 子分类紧凑筛选条；只在父分类或子分类变化时更新，列表加载时保持挂载。 */
const FilmSubTabs = React.memo(function FilmSubTabs({ children, categoryId, label, onSelectChild }) {
  if (!children.length) return null;
  return h('div', { className: 'af-subcats' },
    h('span', { className: 'af-subcats-label' }, '子分类'),
    h('div', { className: 'af-subcat-row', role: 'group', 'aria-label': `${label}子分类` }, children.map((c) => h('button', {
      key: c.id, type: 'button', className: `af-subcat-chip${String(categoryId) === String(c.id) ? ' is-active' : ''}`,
      onClick: () => onSelectChild(c),
    }, c.name))));
});

/** 影视首页：当前站点的分类 + 最近更新，点卡片直接进详情；站点切换或加载失败时重新拉取。 */
function FilmHome({ rpc, onOpen, siteId = '' }) {
  const [home, setHome] = React.useState({ loading: true, error: '', siteId: '', siteName: '', categories: [], items: [], page: 1, hasMore: false, total: 0, categoryId: '', categoryName: '', parentId: '' });
  const [busyMore, setBusyMore] = React.useState(false);
  const [reloadToken, setReloadToken] = React.useState(0);
  const seqRef = React.useRef(0);
  const busyRef = React.useRef(false);
  const scrollRef = React.useRef(null);
  React.useEffect(() => {
    let alive = true;
    const seq = ++seqRef.current;
    setHome((prev) => ({ ...prev, loading: true, error: '', siteId: '', siteName: '', categories: [], items: [], page: 1, hasMore: false, total: 0, categoryId: '', categoryName: '', parentId: '' }));
    if (!rpc || typeof rpc.filmHome !== 'function') { setHome((prev) => ({ ...prev, loading: false })); return undefined; }
    Promise.resolve().then(() => rpc.filmHome()).then((result) => {
      if (!alive || seq !== seqRef.current) return;
      const items = Array.isArray(result?.items) ? result.items : [];
      setHome({
        loading: false, error: '', siteId: result?.siteId || '', siteName: result?.siteName || '',
        categories: Array.isArray(result?.categories) ? result.categories : [], items,
        page: Number(result?.page) || 1, hasMore: result?.hasMore === true,
        total: Number(result?.total) || items.length, categoryId: '', categoryName: '', parentId: '',
      });
    }).catch((error) => {
      if (!alive || seq !== seqRef.current) return;
      setHome((prev) => ({ ...prev, loading: false, error: (error && error.message) || '加载失败' }));
    });
    return () => { alive = false; };
  }, [rpc, siteId, reloadToken]);

  const handleOpen = React.useCallback((item) => {
    if (onOpen && item) onOpen(home.siteId, item.id);
  }, [onOpen, home.siteId]);

  const scrollHomeTop = () => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };

  const browse = (opts = {}) => {
    if (!home.siteId || !rpc || typeof rpc.filmBrowse !== 'function') return;
    const page = opts.page ?? 1;
    const append = !!opts.append;
    if (append && busyRef.current) return;
    const seq = ++seqRef.current;
    const categoryId = opts.categoryId ?? home.categoryId;
    const categoryName = opts.categoryName ?? home.categoryName;
    const parentId = opts.parentId ?? home.parentId;
    if (append) { busyRef.current = true; setBusyMore(true); }
    else {
      busyRef.current = false;
      setBusyMore(false);
      scrollHomeTop();
      setHome((prev) => ({ ...prev, loading: true, error: '', items: [], page: 1, hasMore: false, total: 0, categoryId, categoryName, parentId }));
    }
    Promise.resolve().then(() => rpc.filmBrowse({ siteId: home.siteId, categoryId, page })).then((result) => {
      if (seq !== seqRef.current) return;
      busyRef.current = false;
      setBusyMore(false);
      const items = Array.isArray(result?.items) ? result.items : [];
      setHome((prev) => {
        const merged = append ? [...prev.items, ...items.filter((item) => !prev.items.some((old) => old.id === item.id))] : items;
        return { ...prev, loading: false, error: '', items: merged, page: Number(result?.page) || page, hasMore: result?.hasMore === true, total: Number(result?.total) || prev.total };
      });
      if (!append) {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(scrollHomeTop);
        else scrollHomeTop();
      }
    }).catch((error) => {
      if (seq !== seqRef.current) return;
      busyRef.current = false;
      setBusyMore(false);
      setHome((prev) => ({ ...prev, loading: false, error: (error && error.message) || '加载失败' }));
    });
  };

  const browseRef = React.useRef(null);
  browseRef.current = browse;
  const categoriesRef = React.useRef(home.categories);
  categoriesRef.current = home.categories;
  const parentIdRef = React.useRef(home.parentId);
  parentIdRef.current = home.parentId;

  const selectRecommend = React.useCallback(() => {
    if (browseRef.current) browseRef.current({ page: 1, categoryId: '', categoryName: '', parentId: '' });
  }, []);
  const selectTop = React.useCallback((category) => {
    if (!browseRef.current || !category) return;
    const kids = (categoriesRef.current || []).filter((item) => String(item.parent) === String(category.id));
    const target = kids[0] || category;
    browseRef.current({
      page: 1, categoryId: String(target.id), categoryName: target.name, parentId: String(category.id),
    });
  }, []);
  const selectChild = React.useCallback((child) => {
    if (!browseRef.current || !child) return;
    browseRef.current({
      page: 1, categoryId: String(child.id), categoryName: child.name,
      parentId: String(child.parent ?? parentIdRef.current ?? ''),
    });
  }, []);

  const topCategories = React.useMemo(
    () => home.categories.filter((c) => !c.parent || String(c.parent) === '0'),
    [home.categories],
  );
  const children = React.useMemo(
    () => (home.parentId ? home.categories.filter((c) => String(c.parent) === String(home.parentId)) : []),
    [home.categories, home.parentId],
  );
  const parentName = React.useMemo(
    () => topCategories.find((c) => String(c.id) === String(home.parentId))?.name || '',
    [topCategories, home.parentId],
  );
  const hasHomeShell = !!home.siteId && home.categories.length > 0;

  if (home.loading && !hasHomeShell) {
    return h('div', { className: 'af-home' },
      h('div', { className: 'af-home-state' }, h('span', { className: 'af-spinner' }), h('span', null, '正在加载影视推荐…')));
  }
  if (home.error && !home.items.length && !hasHomeShell) {
    return h('div', { className: 'af-home' },
      h('div', { className: 'af-home-error' }, h(AfIcon, { name: 'info', size: 15 }),
        h('span', null, '暂时无法加载影视推荐：' + home.error),
        h('button', { className: 'af-btn is-ghost is-sm', type: 'button', onClick: () => setReloadToken((n) => n + 1) }, '重试')));
  }
  if (!home.siteId) return null;
  return h('div', { className: 'af-home' },
    topCategories.length ? h('div', { className: 'af-home-cats' },
      h(FilmTopTabs, {
        topCategories, parentId: home.parentId, recommendActive: !home.parentId && !home.categoryId,
        onSelectRecommend: selectRecommend, onSelectTop: selectTop,
      }),
      h(FilmSubTabs, {
        children, categoryId: home.categoryId, label: parentName || home.categoryName || '当前分类',
        onSelectChild: selectChild,
      })) : null,
    h('div', { className: 'af-home-scroll', ref: scrollRef },
      h('div', { className: 'af-home-body' },
      home.loading
        ? h('div', { className: 'af-home-state' }, h('span', { className: 'af-spinner' }), h('span', null, `正在加载「${home.categoryName || '推荐'}」…`))
        : home.error && !home.items.length
          ? h('div', { className: 'af-home-error' }, h(AfIcon, { name: 'info', size: 15 }),
            h('span', null, '暂时无法加载这个分类：' + home.error),
            h('button', { className: 'af-btn is-ghost is-sm', type: 'button', onClick: () => browse({ page: 1 }) }, '重试'))
          : home.items.length
            ? h('div', { className: 'af-grid' }, home.items.map((item, index) => h(FilmCard, {
              key: item.id ?? index, item, onOpen: handleOpen,
            })))
            : h('div', { className: 'af-group-empty' }, '这个分类暂时没有影片'),
      !home.loading && home.error && home.items.length
        ? h('div', { className: 'af-home-error is-inline' }, h('span', null, '加载更多失败：' + home.error))
        : null,
      !home.loading ? h(ScrollMore, {
        hasMore: home.hasMore && !home.error, loading: busyMore, itemCount: home.items.length,
        onLoad: () => browse({ page: home.page + 1, append: true }),
      }) : null)));
}

/**
 * 进入站点管理时是否应直接展开导入表单。
 * 配置尚未读到、读取失败（快照为空）或确实没有站点时需要导入入口；
 * 已读到站点时只展示管理列表，不覆盖用户主动打开/收起的选择。
 */
export function shouldAutoOpenSiteImport(snapshot) {
  const sources = snapshot && Array.isArray(snapshot.sources) ? snapshot.sources : null;
  return !sources || sources.length === 0;
}

export function FilmApp({ rpc, Hls, onMusic, version = 'dev', settingsOpen = false, settingsPane = 'settings', onOpenSettings, filmOpen = true, renderSettings }) {
  const HlsLib = Hls || null;
  const [snapshot, setSnapshotState] = React.useState(null);
  const [fatal, setFatal] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [view, setViewState] = React.useState('search');
  const [scope, setScope] = React.useState('site');
  const [keyword, setKeyword] = React.useState('');
  const [keywordInput, setKeywordInput] = React.useState('');
  const [searching, setSearching] = React.useState(false);
  const [searchingMore, setSearchingMore] = React.useState(false);
  const [searchError, setSearchError] = React.useState('');
  const [searchResult, setSearchResult] = React.useState(null);
  const [page, setPage] = React.useState(1);
  const [detail, setDetailState] = React.useState(null);
  const [detailKey, setDetailKey] = React.useState('');
  const [detailSiteId, setDetailSiteId] = React.useState('');
  const [detailVideoId, setDetailVideoId] = React.useState('');
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState('');
  const [detailLine, setDetailLineState] = React.useState(0);
  const [playing, setPlayingState] = React.useState(null);
  const [stageOpen, setStageOpenState] = React.useState(false);
  const [pendingMusicSwitch, setPendingMusicSwitch] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importBusy, setImportBusy] = React.useState(false);
  const [exportBusy, setExportBusy] = React.useState(false);
  const [importError, setImportError] = React.useState('');
  const [confirmRemoveId, setConfirmRemoveId] = React.useState('');
  const [confirmClearHistory, setConfirmClearHistory] = React.useState(false);
  const [busyKey, setBusyKeyState] = React.useState('');
  const [toasts, setToasts] = React.useState([]);
  const [managerNotice, setManagerNotice] = React.useState(null);
  const [, bumpVideoUi] = React.useReducer((n) => n + 1, 0);
  const [stageMenu, setStageMenuState] = React.useState('');
  const [hlsLevel, setHlsLevelState] = React.useState(-1);
  const [controlsShown, setControlsShown] = React.useState(true);
  const videoWrapRef = React.useRef(null);
  const stageMenuRef = React.useRef('');
  const stageControlsTimerRef = React.useRef(null);
  const stageControlRef = React.useRef({});

  const mountedRef = React.useRef(false);
  const snapshotRef = React.useRef(null);
  const loadSeqRef = React.useRef(0);
  const viewRef = React.useRef('search');
  const returnViewRef = React.useRef('search');
  const detailRef = React.useRef(null);
  const detailKeyRef = React.useRef('');
  const detailSiteIdRef = React.useRef('');
  const detailVideoIdRef = React.useRef('');
  const detailLineRef = React.useRef(0);
  const playingRef = React.useRef(null);
  const stageOpenRef = React.useRef(false);
  const busyKeyRef = React.useRef('');
  const importBusyRef = React.useRef(false);
  const connectedRef = React.useRef(false);
  const hlsRef = React.useRef(null);
  const pendingResumeRef = React.useRef(0);
  const lastSavedAtRef = React.useRef(-100);
  const searchSeqRef = React.useRef(0);
  const searchingMoreRef = React.useRef(false);
  const playSeqRef = React.useRef(0);
  const confirmTimerRef = React.useRef(null);
  const confirmClearTimerRef = React.useRef(null);
  const videoRef = React.useRef(null);
  const searchInputRef = React.useRef(null);
  const toastSeqRef = React.useRef(0);
  const toastTimersRef = React.useRef(new Set());
  const videoEventsRef = React.useRef({});
  const scopeRef = React.useRef('site');
  const settingsOpenRef = React.useRef(false);
  const settingsPaneRef = React.useRef('settings');
  settingsOpenRef.current = settingsOpen;
  settingsPaneRef.current = settingsPane;

  const currentSnapshot = React.useCallback(() => snapshotRef.current || EMPTY_SNAPSHOT, []);

  const applySnapshot = React.useCallback((next) => {
    if (!next || !Array.isArray(next.sources)) return;
    snapshotRef.current = next;
    if (mountedRef.current) setSnapshotState(next);
  }, []);

  const toast = React.useCallback((message, kind = 'ok') => {
    if (!message) return;
    const id = ++toastSeqRef.current;
    const text = String(message).slice(0, 200);
    if (mountedRef.current) {
      setToasts((prev) => [...prev, { id, text, kind }]);
      if (settingsOpenRef.current && (settingsPaneRef.current === 'sites' || kind === 'error')) {
        setManagerNotice({ id, text, kind: kind === 'error' ? 'error' : (kind === 'warn' ? 'warn' : 'ok') });
      }
    }
    const timer = setTimeout(() => {
      toastTimersRef.current.delete(timer);
      if (mountedRef.current) {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        setManagerNotice((prev) => (prev && prev.id === id ? null : prev));
      }
    }, kind === 'error' ? 4600 : 3000);
    toastTimersRef.current.add(timer);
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
    detailLineRef.current = index;
    if (mountedRef.current) setDetailLineState(index);
  }, []);

  const updatePlaying = React.useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(playingRef.current) : updater;
    playingRef.current = next;
    if (mountedRef.current) setPlayingState(next);
  }, []);

  const setStageOpen = React.useCallback((next) => {
    stageOpenRef.current = next;
    if (mountedRef.current) setStageOpenState(next);
  }, []);

  const setBusyKey = React.useCallback((key) => {
    busyKeyRef.current = key;
    if (mountedRef.current) setBusyKeyState(key);
  }, []);

  // 首次导入也会返回完整配置，不能让较晚返回的初始读取覆盖它。
  const acceptSettings = React.useCallback((snap) => {
    if (!Array.isArray(snap?.sources)) throw new Error('影视站点配置无效，请重试。');
    loadSeqRef.current += 1;
    applySnapshot(snap);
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
      setFatal(afErr(error));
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
    const previous = scopeRef.current;
    scopeRef.current = value;
    if (mountedRef.current) setScope(value);
    const ok = await act({ type: 'settings.update', settings: { scope: value } }, { silent: true });
    if (!ok) {
      scopeRef.current = previous;
      if (mountedRef.current) setScope(previous);
    }
    return ok;
  }, [act]);

  // ── 历史进度与视频生命周期 ─────────────────────────────────
  const currentHistoryItem = React.useCallback((progress, duration) => {
    const p = playingRef.current;
    if (!p || !p.detail) return null;
    return {
      siteId: p.siteId,
      siteName: p.detail.siteName || '',
      videoId: p.videoId,
      title: p.detail.name,
      poster: p.detail.poster || '',
      year: p.detail.year || '',
      category: p.detail.category || '',
      lineIndex: p.lineIndex,
      episodeIndex: p.episodeIndex,
      lineName: p.lineName || '',
      episodeName: p.episodeName || '',
      progress: Math.max(0, Math.round(Number.isFinite(progress) ? progress : 0)),
      duration: Math.max(0, Math.round(Number.isFinite(duration) ? duration : 0)),
    };
  }, []);

  const writeHistory = React.useCallback((progress, duration, info = '') => {
    const p = playingRef.current;
    if (!p || !p.session) return;
    const item = currentHistoryItem(progress, duration);
    if (!item) return;
    rpc.filmAction({ type: 'history.add', item }).then((result) => {
      if (!mountedRef.current) return;
      if (result && result.state) applySnapshot(result.state);
      if (info) toast(info);
    }).catch(() => { /* 进度落盘失败不打扰播放 */ });
  }, [rpc, currentHistoryItem, applySnapshot, toast]);

  const saveCurrentHistory = React.useCallback((ended = false) => {
    const p = playingRef.current;
    const v = videoRef.current;
    if (!connectedRef.current || !p || !p.session || !v) return;
    const position = ended ? (Number.isFinite(v.duration) && v.duration > 0 ? v.duration : v.currentTime || 0) : (v.currentTime || 0);
    writeHistory(position, Number.isFinite(v.duration) ? v.duration : 0);
  }, [writeHistory]);

  const detachVideo = React.useCallback(() => {
    connectedRef.current = false;
    const hls = hlsRef.current;
    if (hls) { try { hls.destroy(); } catch { /* 忽略 */ } hlsRef.current = null; }
    const v = videoRef.current;
    if (v) {
      try { v.pause(); } catch { /* 忽略 */ }
      try { v.removeAttribute('src'); v.load(); } catch { /* 忽略 */ }
    }
  }, []);

  const attemptPlay = React.useCallback(() => {
    if (!connectedRef.current) return;
    const v = videoRef.current;
    if (!v) return;
    let promise;
    try { promise = v.play(); } catch { return; }
    if (promise && typeof promise.catch === 'function') {
      promise.catch((error) => {
        if (!connectedRef.current || !playingRef.current || !mountedRef.current) return;
        if (error && error.name === 'NotAllowedError') {
          updatePlaying((current) => current ? { ...current, autoplayBlocked: true } : current);
        }
      });
    }
  }, [updatePlaying]);

  const startPlayback = React.useCallback((session) => {
    const url = session.url;
    const v = videoRef.current;
    if (!v) return;
    connectedRef.current = true;
    lastSavedAtRef.current = -100;
    setHlsLevelState(-1);
    stageMenuRef.current = '';
    setStageMenuState('');
    if (session.kind === 'hls') {
      if (HlsLib && typeof HlsLib.isSupported === 'function' && HlsLib.isSupported()) {
        try {
          const hls = new HlsLib({ enableWorker: true, lowLatencyMode: false, maxBufferLength: 40, backBufferLength: 60 });
          hlsRef.current = hls;
          const Events = HlsLib.Events || {};
          hls.on(Events.ERROR || 'hlsError', (_event, data) => {
            if (!data || !data.fatal) return;
            if (!connectedRef.current || !playingRef.current || hlsRef.current !== hls) return;
            const message = `视频流加载失败：${data.details || data.type || '未知错误'}`;
            updatePlaying((current) => current ? { ...current, error: message } : current);
            try { hls.destroy(); } catch { /* 忽略 */ }
            if (hlsRef.current === hls) hlsRef.current = null;
          });
          hls.on(Events.MANIFEST_PARSED || 'hlsManifestParsed', () => { if (connectedRef.current) attemptPlay(); bumpVideoUi(); });
          hls.loadSource(url);
          hls.attachMedia(v);
        } catch (error) {
          const message = `无法初始化 HLS 播放器：${afErr(error)}`;
          updatePlaying((current) => current ? { ...current, error: message } : current);
        }
      } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.src = url;
        attemptPlay();
      } else {
        const message = '当前环境不支持 HLS 播放（缺少 MSE 支持）';
        updatePlaying((current) => current ? { ...current, error: message } : current);
      }
    } else {
      v.src = url;
      attemptPlay();
    }
  }, [HlsLib, attemptPlay, updatePlaying]);

  const resumePointFor = React.useCallback((detailNow, lineIndex, episodeIndex) => {
    const saved = currentSnapshot().history.find((entry) => entry.siteId === detailNow.siteId
      && entry.videoId === String(detailNow.id) && entry.lineIndex === lineIndex && entry.episodeIndex === episodeIndex);
    if (!saved) return 0;
    const progress = Number(saved.progress) || 0;
    const duration = Number(saved.duration) || 0;
    if (progress < 8) return 0;
    if (duration > 0 && progress >= duration - 5) return 0;
    return progress;
  }, [currentSnapshot]);

  const playEpisode = React.useCallback(async (lineIndex, episodeIndex) => {
    const detailNow = detailRef.current;
    const line = detailNow && detailNow.lines && detailNow.lines[lineIndex];
    const episode = line && line.episodes && line.episodes[episodeIndex];
    if (!detailNow || !line || !episode) { toast('剧集不存在，请重新选择', 'warn'); return; }
    saveCurrentHistory();
    detachVideo();
    const seq = ++playSeqRef.current;
    pendingResumeRef.current = resumePointFor(detailNow, lineIndex, episodeIndex);
    const next = {
      detail: detailNow,
      siteId: detailNow.siteId,
      videoId: String(detailNow.id),
      lineIndex,
      episodeIndex,
      lineName: line.name || `线路${lineIndex + 1}`,
      episodeName: episode.name || `第${episodeIndex + 1}集`,
      session: null,
      loading: true,
      error: '',
      autoplayBlocked: false,
    };
    updatePlaying(next);
    setStageOpen(true);
    try {
      const session = await rpc.filmPlay({ siteId: detailNow.siteId, videoId: detailNow.id, lineIndex, episodeIndex });
      if (seq !== playSeqRef.current || !playingRef.current || !mountedRef.current) return;
      const resume = pendingResumeRef.current;
      updatePlaying((current) => current ? {
        ...current,
        session,
        loading: false,
        lineName: session.lineName || current.lineName,
        episodeName: session.episodeName || current.episodeName,
      } : current);
      startPlayback(session);
      writeHistory(Math.max(0, Math.round(resume)), 0);
    } catch (error) {
      if (seq !== playSeqRef.current || !playingRef.current || !mountedRef.current) return;
      const message = afErr(error);
      updatePlaying((current) => current ? { ...current, loading: false, error: message } : current);
    }
  }, [rpc, toast, saveCurrentHistory, detachVideo, resumePointFor, updatePlaying, setStageOpen, startPlayback, writeHistory]);

  const openDetail = React.useCallback(async (siteId, videoId) => {
    if (viewRef.current !== 'detail') returnViewRef.current = viewRef.current;
    setView('detail');
    detailRef.current = null;
    if (mountedRef.current) setDetailState(null);
    const key = `${siteId}|${videoId}`;
    detailKeyRef.current = key;
    detailSiteIdRef.current = siteId;
    detailVideoIdRef.current = videoId;
    if (mountedRef.current) { setDetailKey(key); setDetailSiteId(siteId); setDetailVideoId(videoId); }
    setDetailLine(0);
    if (mountedRef.current) { setDetailLoading(true); setDetailError(''); }
    try {
      const got = await rpc.filmDetail({ siteId, videoId });
      if (detailKeyRef.current !== key || !mountedRef.current) return null;
      detailRef.current = got;
      setDetailState(got);
      const saved = currentSnapshot().history.find((entry) => entry.siteId === siteId
        && (entry.videoId === String(got.id ?? videoId) || entry.videoId === videoId));
      if (saved && got.lines && got.lines[saved.lineIndex]) setDetailLine(saved.lineIndex);
      return got;
    } catch (error) {
      if (detailKeyRef.current !== key || !mountedRef.current) return null;
      setDetailError(afErr(error));
      return null;
    } finally {
      if (detailKeyRef.current === key && mountedRef.current) setDetailLoading(false);
    }
  }, [rpc, setView, setDetailLine, currentSnapshot]);

  const goBackFromDetail = () => setView(returnViewRef.current && returnViewRef.current !== 'detail' ? returnViewRef.current : 'search');

  const retryPlayback = React.useCallback(() => {
    const p = playingRef.current;
    if (!p || !p.detail) return;
    const detailNow = p.detail;
    const lineIndex = p.lineIndex;
    const episodeIndex = p.episodeIndex;
    detailRef.current = detailNow;
    if (viewRef.current !== 'detail') {
      detailKeyRef.current = `${detailNow.siteId}|${detailNow.id}`;
      detailSiteIdRef.current = detailNow.siteId;
      detailVideoIdRef.current = detailNow.id;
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
    playEpisode(lineIndex, episodeIndex);
  }, [setView, setDetailLine, playEpisode]);

  const openStage = (resume) => {
    const p = playingRef.current;
    if (!p) return;
    setStageOpen(true);
    if (p.error && resume) { retryPlayback(); return; }
    if (p.session && !p.loading) attemptPlay();
  };

  const closeStage = React.useCallback(() => {
    if (!stageOpenRef.current) return;
    saveCurrentHistory();
    setStageOpen(false);
    const v = videoRef.current;
    if (v) { try { v.pause(); } catch { /* 忽略 */ } }
  }, [saveCurrentHistory, setStageOpen]);

  const stopPlayback = () => {
    saveCurrentHistory();
    playSeqRef.current += 1;
    detachVideo();
    updatePlaying(null);
    setStageOpen(false);
    pendingResumeRef.current = 0;
  };

  // 有视频正在播放时切换到音乐：先确认，确认后卸载影视（视频暂停并保存记录）。
  const videoPlayingNow = () => {
    const v = videoRef.current;
    return !!playingRef.current && !!v && !v.paused && !v.ended;
  };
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
    if (append && (searching || searchingMoreRef.current)) return;
    const baseKeyword = append ? keyword : (rawKeyword !== undefined ? rawKeyword : keywordInput);
    const nextKeyword = String(baseKeyword ?? '').trim();
    if (!nextKeyword) {
      toast('请输入搜索关键词', 'warn');
      if (searchInputRef.current) searchInputRef.current.focus();
      return;
    }
    if (rawKeyword !== undefined) setKeywordInput(rawKeyword);
    if (!append) setKeyword(nextKeyword);
    setView('search');
    setSearchError('');
    if (append) {
      searchingMoreRef.current = true;
      setSearchingMore(true);
    } else {
      searchingMoreRef.current = false;
      setSearchingMore(false);
      setSearching(true);
      setSearchResult(null);
    }
    setPage(nextPage);
    const seq = ++searchSeqRef.current;
    try {
      const result = await rpc.filmSearch({ keyword: nextKeyword, scope, page: nextPage });
      if (seq !== searchSeqRef.current || !mountedRef.current) return;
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
        setSearchError(afErr(error));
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
    setImportError('');
    try {
      const result = await rpc.filmAction({ type: 'source.import', input: payload });
      if (!mountedRef.current) return;
      acceptSettings(result.state);
      setImportOpen(false);
      if (result.info) toast(result.info);
    } catch (error) {
      const message = afErr(error);
      if (mountedRef.current) { setImportError(message); toast(message, 'error'); }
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
      searchSeqRef.current += 1;
      setSearching(false);
      setSearchResult(null);
      setSearchError('');
      setKeyword('');
      setKeywordInput('');
      setPage(1);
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

  // ── 视频事件只绑定一次，读取 ref 中的最新逻辑 ──────────────
  videoEventsRef.current = {
    loadedmetadata() {
      const v = videoRef.current;
      if (!connectedRef.current || !playingRef.current || !v) return;
      if (pendingResumeRef.current > 0) {
        const target = Number.isFinite(v.duration) && v.duration > 0
          ? Math.min(pendingResumeRef.current, Math.max(0, v.duration - 1))
          : pendingResumeRef.current;
        if (target > 0) {
          try { v.currentTime = target; toast(`已从 ${fmtClock(target)} 继续播放`); } catch { /* 忽略跳转失败 */ }
        }
        pendingResumeRef.current = 0;
      }
    },
    playing() {
      if (!connectedRef.current || !playingRef.current) return;
      const current = playingRef.current;
      if (current.autoplayBlocked) updatePlaying({ ...current, autoplayBlocked: false });
    },
    timeupdate() {
      const v = videoRef.current;
      if (!connectedRef.current || !playingRef.current || !v || !v.currentTime) return;
      if (v.currentTime - lastSavedAtRef.current >= 15) {
        lastSavedAtRef.current = v.currentTime;
        saveCurrentHistory();
      }
    },
    pause() {
      if (connectedRef.current) saveCurrentHistory();
    },
    ended() {
      if (!connectedRef.current || !playingRef.current) return;
      saveCurrentHistory(true);
      const p = playingRef.current;
      const episodes = (p.detail && p.detail.lines && p.detail.lines[p.lineIndex] && p.detail.lines[p.lineIndex].episodes) || [];
      if (p.episodeIndex + 1 < episodes.length) {
        toast('本集已播完，自动播放下一集');
        playEpisode(p.lineIndex, p.episodeIndex + 1);
      } else {
        toast('本线路已播放完毕');
      }
    },
    error() {
      const v = videoRef.current;
      const p = playingRef.current;
      if (!connectedRef.current || !p || !p.session || !v || v.error == null) return;
      if (hlsRef.current) return;
      const message = `视频加载失败（错误码 ${v.error.code}）`;
      updatePlaying({ ...p, error: message });
    },
  };

  React.useEffect(() => {
    const v = videoRef.current;
    if (!v) return undefined;
    const names = ['loadedmetadata', 'playing', 'timeupdate', 'pause', 'ended', 'error'];
    const bound = names.map((name) => {
      const listener = (event) => { const handler = videoEventsRef.current[name]; if (handler) handler(event); };
      v.addEventListener(name, listener);
      return [name, listener];
    });
    const uiNames = ['timeupdate', 'durationchange', 'volumechange', 'play', 'pause', 'ratechange', 'progress', 'seeking', 'seeked', 'loadedmetadata', 'emptied'];
    const uiBound = uiNames.map((name) => {
      const listener = () => bumpVideoUi();
      v.addEventListener(name, listener);
      return [name, listener];
    });
    return () => {
      for (const [name, listener] of bound) v.removeEventListener(name, listener);
      for (const [name, listener] of uiBound) v.removeEventListener(name, listener);
    };
  }, [filmOpen]);

  React.useEffect(() => {
    mountedRef.current = true;
    loadState();
    return () => {
      saveCurrentHistory();
      mountedRef.current = false;
      playSeqRef.current += 1;
      searchSeqRef.current += 1;
      if (confirmTimerRef.current) { clearTimeout(confirmTimerRef.current); confirmTimerRef.current = null; }
      if (confirmClearTimerRef.current) { clearTimeout(confirmClearTimerRef.current); confirmClearTimerRef.current = null; }
      for (const timer of toastTimersRef.current) clearTimeout(timer);
      toastTimersRef.current.clear();
      connectedRef.current = false;
      const hls = hlsRef.current;
      hlsRef.current = null;
      if (hls) { try { hls.destroy(); } catch { /* 忽略 */ } }
      const v = videoRef.current;
      if (v) {
        try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* 忽略 */ }
      }
    };
  }, [loadState, saveCurrentHistory]);

  // ── 渲染 ───────────────────────────────────────────────────
  const snap = snapshot || EMPTY_SNAPSHOT;
  const currentSite = snap.sources.find((site) => site.id === (snap.settings && snap.settings.currentSiteId))
    || snap.sources.find((site) => site.isActive && site.supported) || null;
  const importPane = h(Controls.SourceImport, {
    Icon: AfIcon, film: true, busy: importBusy, error: importError, onSubmit: submitImport,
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

  function renderSearch() {
    if (searching) {
      return h('div', { className: 'af-state' }, h('span', { className: 'af-spinner' }), h('div', { className: 'af-state-text' }, `正在搜索「${keyword}」…`));
    }
    if (searchError) {
      const noSite = /站点源|站点源|站点「|暂不支持|未开启搜索|还没有/.test(searchError);
      const actions = [{ label: '重试', icon: 'refresh', onClick: () => runSearch(page) }];
      if (noSite) actions.push({ label: '去管理站点', icon: 'server', cls: 'is-ghost', onClick: () => { if (typeof onOpenSettings === 'function') onOpenSettings('sites'); } });
      return h(ErrorState, { title: '搜索没有完成', message: searchError, actions });
    }
    if (!searchResult) {
      if (!snap.sources.some((site) => site.supported)) {
        return h(EmptyState, {
          icon: 'server', title: '没有可用的站点', text: '请添加支持 T0 XML 或 T1 JSON 的站点。',
          actions: [{ label: '管理站点', icon: 'server', onClick: () => { if (typeof onOpenSettings === 'function') onOpenSettings('sites'); } }],
        });
      }
      return h(FilmHome, {
        rpc, onOpen: openDetail, siteId: currentSite?.id || '',
      });
    }
    const result = searchResult;
    const groups = Array.isArray(result.groups) ? result.groups : [];
    if (!result.total) {
      return h('div', { className: 'af-search-result' },
        h(EmptyState, {
          icon: 'search', title: '没有找到相关影片',
          text: `站点里暂时搜不到「${result.keyword}」。换个关键词或减少错别字再试试，也可以切到「全部启用站点」扩大范围。`,
          actions: [{ label: '再搜一次', icon: 'refresh', onClick: () => runSearch(1) }, { label: '管理站点', icon: 'server', cls: 'is-ghost', onClick: () => { if (typeof onOpenSettings === 'function') onOpenSettings('sites'); } }],
        }));
    }
    const sections = groups.filter((group) => group && typeof group === 'object').map((group, gi) => {
      let body;
      if (!group.ok) {
        body = h('div', { className: 'af-group-error' }, h(AfIcon, { name: 'info', size: 15 }), h('span', null, `该站点暂时无法搜索：${group.error || '未知错误'}`));
      } else if (!group.items || !group.items.length) {
        body = h('div', { className: 'af-group-empty' }, '这个站点没有匹配的影片。');
      } else {
        body = h('div', { className: 'af-grid' }, group.items.map((item, i) => h('button', {
          key: item.id ?? `${group.siteId || gi}-${i}`, className: 'af-card', type: 'button', title: item.name,
          onClick: () => openDetail(group.siteId, item.id),
        },
        h(Poster, { url: item.poster, extra: item.remarks ? 'has-remarks' : '' }),
        item.remarks ? h('span', { className: 'af-remarks' }, item.remarks) : null,
        h('span', { className: 'af-card-title' }, item.name),
        h('span', { className: 'af-card-meta' }, [item.year, item.category].filter(Boolean).join(' · ') || '影片'))));
      }
      return h('section', { key: group.siteId ?? `group-${gi}`, className: 'af-group' }, body);
    });
    const anyMore = groups.some((group) => group.ok && group.hasMore);
    return h('div', { className: 'af-search-result' }, sections,
      h(ScrollMore, {
        hasMore: anyMore, loading: searchingMore, itemCount: result.total || 0,
        onLoad: () => runSearch(page + 1, undefined, { append: true }),
      }));
  }

  function renderDetail() {
    if (detailLoading) return h(StateBlock, { kind: 'loading', text: '正在加载影片详情与播放线路…' });
    if (detailError) {
      return h(ErrorState, { title: '影片详情加载失败', message: detailError, actions: [
        { label: '重试', icon: 'refresh', onClick: () => openDetail(detailSiteId, detailVideoId) },
        { label: '返回', icon: 'back', cls: 'is-ghost', onClick: goBackFromDetail },
      ] });
    }
    const detailNow = detail;
    if (!detailNow) {
      return h(EmptyState, { icon: 'film', title: '影片信息不可用', text: '请返回重新选择。', actions: [{ label: '返回', onClick: goBackFromDetail }] });
    }
    const favorite = snap.favorites.some((entry) => entry.siteId === detailNow.siteId && entry.videoId === detailNow.id);
    const metaChips = h('div', { className: 'af-chips' },
      detailNow.year ? h('span', { className: 'af-chip' }, detailNow.year) : null,
      detailNow.category ? h('span', { className: 'af-chip' }, detailNow.category) : null,
      detailNow.remarks ? h('span', { className: 'af-chip is-gold' }, detailNow.remarks) : null,
      h('span', { className: 'af-chip is-plain' }, h(AfIcon, { name: 'server', size: 13 }), h('span', null, detailNow.siteName || '')),
      h('span', { className: 'af-chip is-plain' }, detailNow.adapter || ''));
    const info = h('div', { className: 'af-detail-info' },
      h('div', { className: 'af-detail-head' },
        h('h2', { className: 'af-detail-name' }, detailNow.name),
        h('button', { className: 'af-btn is-ghost af-detail-back', type: 'button', onClick: goBackFromDetail },
          h(AfIcon, { name: 'back', size: 16 }), h('span', null, '返回'))),
      metaChips,
      detailNow.summary ? h('p', { className: 'af-detail-summary' }, detailNow.summary) : h('p', { className: 'af-detail-summary is-empty' }, '暂无简介'),
      h('div', { className: 'af-detail-actions' },
        h('button', { className: `af-btn ${favorite ? 'is-active' : 'is-ghost'}`, type: 'button', disabled: busyKey === 'favorite', onClick: () => toggleFavorite(detailNow) },
          h(AfIcon, { name: favorite ? 'heartFilled' : 'heart', size: 16 }), h('span', null, favorite ? '已收藏' : '收藏'))));
    const bodyChildren = [h('div', { key: 'top', className: 'af-detail-top' }, h(Poster, { url: detailNow.poster, extra: 'is-big' }), info)];
    const lines = Array.isArray(detailNow.lines) ? detailNow.lines : [];
    if (!lines.length) {
      bodyChildren.push(h('div', { key: 'no-lines', className: 'af-no-lines' }, h(AfIcon, { name: 'info', size: 16 }), h('span', null, '该影片暂时没有可播放的线路，可能资源已失效或站点限制了播放。')));
      return h('div', { className: 'af-detail' }, bodyChildren);
    }
    const lineIndex = Math.min(Math.max(0, detailLine || 0), lines.length - 1);
    const line = lines[lineIndex];
    const sameVideo = !!playing && playing.detail && playing.siteId === detailNow.siteId && String(playing.videoId) === String(detailNow.id);
    bodyChildren.push(h('div', { key: 'lines', className: 'af-lines' },
      h('div', { className: 'af-lines-head' }, h(AfIcon, { name: 'film', size: 16 }), h('span', null, '播放线路'), h('span', { className: 'af-lines-hint' }, `共 ${lines.length} 条线路，点击线路切换，再选集播放`)),
      h('div', { className: 'af-lines-row' }, lines.map((item, index) => h('button', {
        key: `${index}:${item.id || item.url || ''}`, className: `af-line-chip ${index === lineIndex ? 'is-active' : ''}`, type: 'button', 'data-line-index': index, onClick: () => setDetailLine(index),
      }, h('span', null, (item.name || `线路${index + 1}`).slice(0, 40)), h('span', { className: 'af-line-count' }, `${(item.episodes && item.episodes.length) ?? 0} 集`)))),
      h('div', { className: 'af-ep-head' },
        h('span', { className: 'af-sub-label' }, `线路：${line.name || `线路${lineIndex + 1}`}`),
        h('span', { className: 'af-sub-label' }, `共 ${(line.episodes && line.episodes.length) ?? 0} 集`)),
      h('div', { key: `${lineIndex}:${line.name || ''}`, className: 'af-ep-grid' }, (line.episodes || []).map((episode, index) => {
        const active = sameVideo && playing.lineIndex === lineIndex && playing.episodeIndex === index;
        return h('button', {
          key: `${lineIndex}:${index}`, className: `af-ep ${active ? 'is-active' : ''}`, type: 'button', title: episode.name || `第${index + 1}集`, 'data-ep-index': index,
          onClick: () => playEpisode(lineIndex, index),
        }, h('span', { className: 'af-ep-index' }, String(index + 1).padStart(2, '0')), h('span', { className: 'af-ep-name' }, episode.name || `第${index + 1}集`));
      }))));
    return h('div', { className: 'af-detail' }, bodyChildren);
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

  function renderSources() {
    const sites = snap.sources || [];
    const currentId = currentSite && currentSite.id ? currentSite.id : (snap.settings && snap.settings.currentSiteId);
    const maxSources = snap.limits && snap.limits.maxSources != null ? snap.limits.maxSources : 100;
    const rows = sites.map((site) => {
      const isCurrent = site.id === currentId;
      const confirming = confirmRemoveId === site.id;
      return h('div', { key: site.id, className: 'af-site' + (isCurrent ? ' is-current' : '') },
        h('div', { className: 'af-site-icon' }, h(AfIcon, { name: 'globe', size: 22 })),
        h('div', { className: 'af-site-main' },
          h('div', { className: 'af-site-name' }, h('span', null, site.name),
            h('div', { className: 'af-site-badges' },
              h('span', { className: `af-badge ${site.supported ? 'is-green' : 'is-red'}` }, site.adapter || '未知类型'),
              isCurrent ? h('span', { className: 'af-badge is-gold' }, '当前站点') : null,
              site.isActive ? null : h('span', { className: 'af-badge is-dim' }, '已停用'),
              site.group ? h('span', { className: 'af-badge is-dim' }, site.group) : null)),
          h('div', { className: 'af-site-api', title: site.api }, site.api),
          site.supported ? null : h('div', { className: 'af-site-warn' }, site.unsupportedReason || '该站点类型暂不支持')),
        h('div', { className: 'af-site-actions' },
          site.supported && !isCurrent ? h('button', { className: 'af-btn is-ghost is-sm', type: 'button', disabled: busyKey === `cur:${site.id}`, onClick: () => switchSite(site) },
            h(AfIcon, { name: 'check', size: 14 }), h('span', null, '设为当前')) : null,
          site.supported ? h('button', { className: `af-btn is-sm ${site.isActive ? 'is-ghost' : 'is-primary'}`, type: 'button', disabled: busyKey === `tog:${site.id}`, onClick: () => toggleSite(site) },
            h('span', null, site.isActive ? '停用' : '启用')) : null,
          h('button', { className: `af-btn is-sm ${confirming ? 'is-danger' : 'is-ghost'}`, type: 'button', disabled: busyKey === `rm:${site.id}`, title: '移除站点', 'aria-label': (confirming ? '确认移除' : '移除站点') + site.name, onClick: () => removeSite(site) },
            h(AfIcon, { name: 'trash', size: 14 }), h('span', null, confirming ? '确认移除' : '移除'))));
    });
    const notice = managerNotice
      ? h('div', { className: `ac-manager-notice is-${managerNotice.kind}`, role: 'status', 'data-film-manager-notice': '' }, managerNotice.text)
      : null;
    return h('div', { className: 'af-sources af-sources-embedded', 'data-film-manager': '' },
      h('div', { className: 'ac-manager-bar' },
        h('div', { className: 'ac-manager-summary' },
          h('strong', null, snapshot ? `已导入 ${sites.length} / ${maxSources} 个站点` : '影视站点'),
          h('span', { title: currentSite?.name || '' }, loading ? '正在读取站点列表…' : fatal ? '站点列表暂不可用' : currentSite ? `当前站点：${currentSite.name}` : '尚未启用站点')),
        h('div', { className: 'ac-manager-actions' },
          h('button', {
            className: 'af-btn is-ghost ac-manager-export', type: 'button', 'data-film-export': '',
            title: canExportSites ? `导出全部 ${sites.length} 个站点为 JSON` : '还没有可导出的站点',
            disabled: exportBusy || !canExportSites, onClick: exportSites,
          }, h(AfIcon, { name: 'download', size: 15 }), h('span', null, exportBusy ? '导出中…' : '导出站点')),
          h('button', {
            className: `af-btn ac-manager-toggle ${importOpen ? 'is-ghost' : 'is-primary'}`, type: 'button',
            'data-film-import-toggle': '', 'aria-expanded': importOpen ? 'true' : 'false', disabled: importBusy,
            onClick: () => { setImportOpen((open) => !open); setImportError(''); },
          }, h(AfIcon, { name: importOpen ? 'close' : 'plus', size: 16 }), h('span', null, importOpen ? '收起导入' : '导入站点')))),
      importOpen ? h('div', { className: 'ac-manager-import af-manager-import' }, importPane) : null,
      notice,
      sites.length
        ? h('div', { className: 'af-site-list' }, rows)
        : snapshot && !importOpen ? h('div', { className: 'ac-manager-empty' }, '尚未导入影视站点。点击「导入站点」粘贴配置或选择 JSON 文件。') : null,
      sites.length ? h('p', { className: 'af-sources-tip' }, '停用的站点会保留配置，不参与聚合搜索。') : null);
  }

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
    viewNode = renderDetail();
  } else {
    viewNode = renderSearch();
  }

  const stageVisible = stageOpen && !!playing;
  const nowShow = !!playing && !stageOpen;
  const homeVisible = view === 'search' && !searching && !searchError && !searchResult
    && !loading && !fatal && snap.sources.some((site) => site.supported);

  // ── zyfun 风格自定义播放控制（快进/快退、清晰度/线路、倍速、音量、全屏）──
  const setStageMenu = (next) => {
    const value = next || '';
    stageMenuRef.current = value;
    setStageMenuState(value);
  };
  const stageShowControls = () => {
    setControlsShown(true);
    if (stageControlsTimerRef.current) clearTimeout(stageControlsTimerRef.current);
    stageControlsTimerRef.current = setTimeout(() => {
      stageControlsTimerRef.current = null;
      setControlsShown(false);
    }, 3000);
  };
  const stageVideo = videoRef.current;
  const stagePaused = !stageVideo || stageVideo.paused;
  const stageTime = stageVideo && Number.isFinite(stageVideo.currentTime) ? stageVideo.currentTime : 0;
  const stageDuration = stageVideo && Number.isFinite(stageVideo.duration) && stageVideo.duration > 0 ? stageVideo.duration : 0;
  const stageVolume = stageVideo && Number.isFinite(stageVideo.volume) ? stageVideo.volume : 1;
  const stageMuted = !!(stageVideo && stageVideo.muted);
  const stageRate = stageVideo && Number.isFinite(stageVideo.playbackRate) ? stageVideo.playbackRate : 1;
  const stageLines = playing && playing.detail && Array.isArray(playing.detail.lines) ? playing.detail.lines : [];
  const hlsLevels = hlsRef.current && Array.isArray(hlsRef.current.levels) ? hlsRef.current.levels : [];
  const stageControlsVisible = controlsShown || stagePaused || !!stageMenu
    || !!(playing && (playing.loading || playing.error || playing.autoplayBlocked));
  const stageProgress = stageDuration > 0 ? Math.min(100, (stageTime / stageDuration) * 100) : 0;
  const stageLevelLabel = (level, index) => {
    if (level && level.height) return `${level.height}P`;
    if (level && level.width) return `${level.width}宽`;
    return `清晰度${index + 1}`;
  };
  const stageQualityLabel = hlsLevel >= 0 && hlsLevels[hlsLevel]
    ? stageLevelLabel(hlsLevels[hlsLevel], hlsLevel)
    : (hlsLevels.length > 1 ? '自动' : ((playing && playing.lineName) || '清晰度'));
  const stageFullscreen = typeof document !== 'undefined' && !!document.fullscreenElement;

  const toggleStagePlay = () => {
    const v = videoRef.current;
    const p = playingRef.current;
    if (!v || !p) return;
    if (p.error) { retryPlayback(); return; }
    if (v.paused) {
      if (p.autoplayBlocked) updatePlaying({ ...p, autoplayBlocked: false });
      attemptPlay();
      stageShowControls();
    } else {
      try { v.pause(); } catch { /* 忽略 */ }
    }
  };
  const seekStageBy = (delta) => {
    const v = videoRef.current;
    if (!v) return;
    const limit = Number.isFinite(v.duration) && v.duration > 0 ? Math.max(0, v.duration - 0.2) : Number.MAX_SAFE_INTEGER;
    const target = Math.min(Math.max(0, (Number(v.currentTime) || 0) + delta), limit);
    try { v.currentTime = target; } catch { /* 元数据尚未就绪 */ }
    stageShowControls();
  };
  const setStageProgress = (fraction) => {
    const v = videoRef.current;
    if (!v || !(v.duration > 0) || !Number.isFinite(v.duration)) return;
    try { v.currentTime = Math.min(Math.max(0, fraction * v.duration), Math.max(0, v.duration - 0.2)); } catch { /* 忽略 */ }
  };
  const toggleStageMute = () => {
    const v = videoRef.current;
    if (v) v.muted = !v.muted;
  };
  const changeStageVolume = (value) => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.min(1, Math.max(0, Number(value) || 0));
    if (v.volume > 0) v.muted = false;
  };
  const changeStageRate = (rate) => {
    const v = videoRef.current;
    if (v) { try { v.playbackRate = rate; } catch { /* 忽略 */ } }
    setStageMenu('');
  };
  const toggleStageFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) { try { document.exitFullscreen(); } catch { /* 忽略 */ } return; }
    const el = videoWrapRef.current;
    if (el && typeof el.requestFullscreen === 'function') el.requestFullscreen().catch(() => {});
  };
  const selectStageLine = (lineIndex) => {
    const p = playingRef.current;
    if (!p) return;
    setStageMenu('');
    if (lineIndex === p.lineIndex) return;
    const v = videoRef.current;
    const resume = v && Number.isFinite(v.currentTime) && v.currentTime > 0 ? v.currentTime : 0;
    playEpisode(lineIndex, p.episodeIndex);
    pendingResumeRef.current = resume;
  };
  const selectHlsLevel = (index) => {
    const hls = hlsRef.current;
    if (hls) { try { hls.currentLevel = index; } catch { /* 忽略 */ } }
    setHlsLevelState(index);
    setStageMenu('');
  };
  stageControlRef.current = { toggle: toggleStagePlay, seekBy: seekStageBy, fullscreen: toggleStageFullscreen, mute: toggleStageMute };

  React.useEffect(() => {
    if (!stageVisible) {
      if (stageControlsTimerRef.current) { clearTimeout(stageControlsTimerRef.current); stageControlsTimerRef.current = null; }
      return undefined;
    }
    setControlsShown(true);
    if (stageControlsTimerRef.current) clearTimeout(stageControlsTimerRef.current);
    stageControlsTimerRef.current = setTimeout(() => {
      stageControlsTimerRef.current = null;
      setControlsShown(false);
    }, 3200);
    return () => {
      if (stageControlsTimerRef.current) { clearTimeout(stageControlsTimerRef.current); stageControlsTimerRef.current = null; }
    };
  }, [stageVisible, playing && playing.episodeIndex, playing && playing.lineIndex]);

  React.useEffect(() => {
    if (!stageVisible || pendingMusicSwitch) return undefined;
    const onKey = (event) => {
      const target = event.target;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        stageControlRef.current.toggle?.();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stageControlRef.current.seekBy?.(-10);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stageControlRef.current.seekBy?.(10);
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        stageControlRef.current.fullscreen?.();
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        stageControlRef.current.mute?.();
      } else if (event.key === 'Escape') {
        if (stageMenuRef.current) {
          event.preventDefault();
          stageMenuRef.current = '';
          setStageMenuState('');
        } else {
          closeStage();
        }
      }
    };
    const onFullscreenChange = () => bumpVideoUi();
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [stageVisible, closeStage, pendingMusicSwitch]);

  const nowText = playing
    ? `${playing.error ? '播放失败 · ' : playing.loading ? '正在加载 · ' : '正在播放 · '}${(playing.detail && playing.detail.name) || ''}${playing.episodeName ? ` · ${playing.episodeName}` : ''}`
    : '';
  const pendingVideoName = (playing && playing.detail && playing.detail.name) || '';
  const pendingVideoEpisode = (playing && playing.episodeName) || '';
  const switchToMusicMessage = pendingVideoName
    ? `视频《${pendingVideoName}》${pendingVideoEpisode ? ' ' + pendingVideoEpisode : ''}正在播放，切换到音乐后将停止播放，是否切换？`
    : '有视频正在播放，切换到音乐后将停止播放，是否切换？';

  let overlay = null;
  if (playing && !stageVisible) {
      overlay = null;
  } else if (playing) {
    if (playing.loading) {
      overlay = h('div', { className: 'af-stage-overlay' }, h('span', { className: 'af-spinner is-big' }), h('div', { className: 'af-stage-tip' }, '正在解析播放地址…'));
    } else if (playing.error) {
      overlay = h('div', { className: 'af-stage-overlay is-solid' },
        h('div', { className: 'af-stage-error-icon' }, h(AfIcon, { name: 'info', size: 30 })),
        h('div', { className: 'af-stage-error-title' }, '播放没有成功'),
        h('div', { className: 'af-stage-error-text' }, playing.error),
        h('div', { className: 'af-stage-error-actions' },
          h('button', { className: 'af-btn is-primary', type: 'button', onClick: () => retryPlayback() }, h(AfIcon, { name: 'refresh', size: 16 }), h('span', null, '重试')),
          h('button', { className: 'af-btn is-ghost', type: 'button', onClick: () => closeStage() }, h('span', null, '收起'))));
    } else if (playing.autoplayBlocked) {
      overlay = h('div', { className: 'af-stage-overlay is-soft' },
        h('button', { className: 'af-bigplay', type: 'button', title: '点击播放', 'aria-label': '点击播放', onClick: () => {
          const current = playingRef.current;
          if (!current) return;
          updatePlaying({ ...current, autoplayBlocked: false });
          attemptPlay();
        } }, h(AfIcon, { name: 'play', size: 34 })));
    }
  }

  React.useEffect(() => {
    if (settingsOpen && settingsPane === 'sites') {
      // 空配置、配置仍在读取或读取失败时，没有可管理的默认站点，直接展开导入表单。
      // 只在进入站点管理时判断一次；后续快照到达或用户手动收起，都不会强行重开。
      if (shouldAutoOpenSiteImport(snapshotRef.current)) {
        setImportError('');
        setImportOpen(true);
      }
      return;
    }
    setImportOpen(false);
    setImportError('');
    setConfirmRemoveId('');
    setManagerNotice(null);
  }, [settingsOpen, settingsPane]);

  // 音乐页只读取站点配置并提供操作，不挂载影视首页或视频元素。
  const settings = settingsOpen && renderSettings ? renderSettings({
    snapshot, fatal, retryLoad, changeScope, switchSiteById,
    error: managerNotice?.kind === 'error' ? managerNotice.text : '',
    showImport: () => { setImportError(''); setImportOpen(true); },
    manager: settingsPane === 'sites' ? renderSources() : null,
  }) : null;

  const film = filmOpen && h('div', { className: 'af-root', 'data-view': view, 'data-version': version || 'dev' },
    h('section', { className: 'ac-main af-main' },
      h(Controls.Toolbar, {
        Icon: AfIcon, film: true, view, onView: setView, onSwitch: requestMusicSwitch, settingsOpen, onOpenSettings,
        sourceName: currentSite?.name, query: keywordInput, onQuery: setKeywordInput, searching,
        inputRef: searchInputRef, onSearch: () => runSearch(1),
        scopes: SEARCH_SCOPES, scope, onScope: changeScope,
      }),
      h('div', { className: `af-view${homeVisible ? ' is-home' : ''}` }, viewNode),
      h('div', { className: 'af-nowbar', hidden: !nowShow },
        h('span', { className: 'af-nowbar-dot' }),
        h('span', { className: 'af-nowbar-text' }, nowText),
        h('button', { className: 'af-btn is-primary is-sm', type: 'button', onClick: () => openStage(true) }, h(AfIcon, { name: 'play', size: 14 }), h('span', null, '继续观看')),
        h('button', { className: 'af-icon-btn', type: 'button', title: '停止播放', 'aria-label': '停止播放', onClick: stopPlayback }, h(AfIcon, { name: 'stop', size: 16 })))),
    h('div', { className: 'af-stage', hidden: !stageVisible, role: 'dialog', 'aria-label': '影视播放器' },
      h('div', { className: 'af-stage-head' },
        h('button', { className: 'af-icon-btn af-stage-close', type: 'button', title: '收起播放器', 'aria-label': '收起播放器', onClick: () => closeStage() }, h(AfIcon, { name: 'back', size: 20 })),
        h('div', { className: 'af-stage-meta' },
          h('strong', { className: 'af-stage-title' }, (playing && playing.detail && playing.detail.name) || (stageVisible ? '正在播放' : '')),
          h('span', { className: 'af-stage-sub' }, playing ? [playing.lineName, playing.episodeName].filter(Boolean).join(' · ') : '')),
        h('button', {
          className: 'af-btn is-ghost is-sm af-stage-switch', type: 'button', title: '切换到音乐', 'aria-label': '切换到音乐',
          'data-switch-to': 'music', onClick: requestMusicSwitch,
        }, h(AfIcon, { name: 'music', size: 15 }), h('span', null, '音乐'))),
      h('div', {
        className: `af-video-wrap${stageControlsVisible ? ' show-controls' : ''}`,
        ref: videoWrapRef,
        onPointerMove: () => { if (stageVisible) stageShowControls(); },
      },
        h('video', {
          ref: videoRef, className: 'af-video', controls: false, playsInline: true, preload: 'metadata', 'aria-label': '影视播放器',
          onClick: () => toggleStagePlay(), onDoubleClick: () => toggleStageFullscreen(),
        }),
        overlay,
        h(Controls.ConfirmDialog, {
          open: pendingMusicSwitch, title: '视频正在播放', message: switchToMusicMessage,
          confirmText: '切换', cancelText: '取消',
          onConfirm: confirmMusicSwitch, onCancel: cancelMusicSwitch,
        }),
        stageVisible && !(playing && playing.error)
          ? h('div', { className: `af-qcontrols${stageControlsVisible ? ' is-visible' : ''}`, role: 'group', 'aria-label': '播放控制', onPointerDown: (event) => { event.stopPropagation(); stageShowControls(); } },
            h('div', { className: 'af-q-progress-row' },
              h('input', {
                className: 'af-q-progress', type: 'range', min: 0, max: 1000, step: 1,
                value: stageDuration > 0 ? Math.round(Math.min(1, stageTime / stageDuration) * 1000) : 0,
                disabled: stageDuration <= 0, 'aria-label': '播放进度', style: { '--af-fill': `${stageProgress}%` },
                onChange: (event) => setStageProgress(Number(event.target.value) / 1000),
              })),
            h('div', { className: 'af-q-bar' },
              h('div', { className: 'af-q-left' },
                h('button', { className: 'af-q-btn af-q-play', type: 'button', title: stagePaused ? '播放' : '暂停', 'aria-label': stagePaused ? '播放' : '暂停', onClick: () => toggleStagePlay() }, h(AfIcon, { name: stagePaused ? 'play' : 'pause', size: 20 })),
                h('button', { className: 'af-q-btn', type: 'button', title: '上一集', 'aria-label': '上一集', disabled: !playing || playing.episodeIndex <= 0, onClick: () => { const p = playingRef.current; if (p && p.episodeIndex > 0) playEpisode(p.lineIndex, p.episodeIndex - 1); } }, h(AfIcon, { name: 'prev', size: 17 })),
                h('button', { className: 'af-q-btn af-q-skip', type: 'button', title: '快退 10 秒（←）', 'aria-label': '快退 10 秒', onClick: () => seekStageBy(-10) }, h(AfIcon, { name: 'rewind', size: 17 }), h('span', null, '10s')),
                h('button', { className: 'af-q-btn af-q-skip', type: 'button', title: '快进 10 秒（→）', 'aria-label': '快进 10 秒', onClick: () => seekStageBy(10) }, h(AfIcon, { name: 'forward', size: 17 }), h('span', null, '10s')),
                h('button', { className: 'af-q-btn', type: 'button', title: '下一集', 'aria-label': '下一集', disabled: !playing || !playing.detail || playing.episodeIndex + 1 >= ((playing.detail.lines[playing.lineIndex] || {}).episodes || []).length, onClick: () => { const p = playingRef.current; const eps = p && p.detail && p.detail.lines[p.lineIndex] ? p.detail.lines[p.lineIndex].episodes || [] : []; if (p && p.episodeIndex + 1 < eps.length) playEpisode(p.lineIndex, p.episodeIndex + 1); } }, h(AfIcon, { name: 'next', size: 17 })),
                h('span', { className: 'af-q-time' }, `${fmtClock(stageTime)} / ${stageDuration > 0 ? fmtClock(stageDuration) : '--:--'}`)),
              h('div', { className: 'af-q-right' },
                h('div', { className: 'af-q-menu-wrap' },
                  h('button', { className: 'af-q-text-btn', type: 'button', title: '清晰度 / 线路', 'aria-label': '清晰度 / 线路', onClick: () => setStageMenu(stageMenu === 'quality' ? '' : 'quality') }, h('span', null, stageQualityLabel), h(AfIcon, { name: 'chevronDown', size: 14 })),
                  stageMenu === 'quality'
                    ? h('div', { className: 'af-q-menu', role: 'menu' },
                      hlsLevels.length > 1 ? h('div', { className: 'af-q-menu-title' }, '清晰度') : null,
                      hlsLevels.length > 1 ? h('button', { type: 'button', className: `af-q-menu-item${hlsLevel < 0 ? ' is-active' : ''}`, onClick: () => selectHlsLevel(-1) }, h('span', null, '自动'), hlsLevel < 0 ? h('span', { className: 'af-q-check' }, '✓') : null) : null,
                      hlsLevels.length > 1 ? hlsLevels.map((level, index) => h('button', { key: `lv-${index}`, type: 'button', className: `af-q-menu-item${hlsLevel === index ? ' is-active' : ''}`, onClick: () => selectHlsLevel(index) }, h('span', null, stageLevelLabel(level, index)), hlsLevel === index ? h('span', { className: 'af-q-check' }, '✓') : null)) : null,
                      stageLines.length ? h('div', { className: 'af-q-menu-title' }, '线路') : null,
                      stageLines.map((line, index) => h('button', { key: `ln-${index}`, type: 'button', className: `af-q-menu-item${playing && playing.lineIndex === index ? ' is-active' : ''}`, title: line.name || `线路${index + 1}`, onClick: () => selectStageLine(index) }, h('span', null, (line.name || `线路${index + 1}`).slice(0, 40)), playing && playing.lineIndex === index ? h('span', { className: 'af-q-check' }, '✓') : null)))
                    : null),
                h('div', { className: 'af-q-menu-wrap' },
                  h('button', { className: 'af-q-text-btn', type: 'button', title: '倍速', 'aria-label': `倍速 ${stageRate}x`, onClick: () => setStageMenu(stageMenu === 'speed' ? '' : 'speed') }, `${Number(stageRate.toFixed(2))}x`),
                  stageMenu === 'speed'
                    ? h('div', { className: 'af-q-menu', role: 'menu' },
                      h('div', { className: 'af-q-menu-title' }, '倍速'),
                      [0.75, 1, 1.25, 1.5, 2].map((rate) => h('button', { key: rate, type: 'button', className: `af-q-menu-item${Math.abs(stageRate - rate) < 0.01 ? ' is-active' : ''}`, onClick: () => changeStageRate(rate) }, h('span', null, `${rate}x`), Math.abs(stageRate - rate) < 0.01 ? h('span', { className: 'af-q-check' }, '✓') : null)))
                    : null),
                h('button', { className: 'af-q-btn', type: 'button', title: stageMuted ? '取消静音（M）' : '静音（M）', 'aria-label': stageMuted ? '取消静音' : '静音', onClick: () => toggleStageMute() }, h(AfIcon, { name: stageMuted || stageVolume === 0 ? 'mute' : 'volume', size: 18 })),
                h('input', { className: 'af-q-volume', type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': '音量', value: stageMuted ? 0 : stageVolume, style: { '--af-fill': `${(stageMuted ? 0 : stageVolume) * 100}%` }, onChange: (event) => changeStageVolume(Number(event.target.value)) }),
                h('button', { className: 'af-q-btn', type: 'button', title: stageFullscreen ? '退出全屏' : '全屏（F）', 'aria-label': stageFullscreen ? '退出全屏' : '全屏', onClick: () => toggleStageFullscreen() }, h(AfIcon, { name: stageFullscreen ? 'exitFullscreen' : 'fullscreen', size: 18 })))))
          : null)),
    h('div', { className: 'af-toasts', role: 'status', 'aria-live': 'polite' }, toasts.map((item) => h('div', { key: item.id, className: `af-toast is-${item.kind}` }, item.text))));
  return h(React.Fragment, null,
    filmOpen ? h('div', { className: 'ac-film-host' }, film) : null,
    settings);
}
