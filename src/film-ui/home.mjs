import { lifetime, refreshRows } from '../session/store.mjs';
import { useScroll } from '../session/scroll.mjs';
import * as React from 'react';
import * as Controls from 'controls';
import { AfIcon, Poster, ScrollMore } from './shared.mjs';

const h = React.createElement;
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
export function FilmHome({ rpc, session, onOpen, siteId = '' }) {
  const preference = 'film:category:' + siteId;
  const listKey = category => 'film:home:' + JSON.stringify([siteId, category]);
  const key = listKey(session.pref(preference) || '');
  const cached = session.read(key);
  const [home, setHome] = React.useState(cached ?? { loading: true, error: '', siteId: '', siteName: '', categories: [], items: [], page: 1, hasMore: false, total: 0, categoryId: '', categoryName: '', parentId: '' });
  const [busyMore, setBusyMore] = React.useState(false);
  const [reloadToken, setReloadToken] = React.useState(0);
  const seqRef = React.useRef(0);
  const busyRef = React.useRef(false);
  const scrollRef = React.useRef(null);
  const currentKey = listKey(home.categoryId);
  const scroll = useScroll(session, currentKey, !home.loading, scrollRef);
  React.useEffect(() => {
    if (!home.siteId || home.loading || home.error) return;
    session.save(currentKey, home, lifetime.list);
    session.remember(preference, home.categoryId);
  }, [home, currentKey, preference, session]);
  React.useEffect(() => {
    const previous = session.read(key);
    if (!reloadToken && session.fresh(key)) return;
    let alive = true;
    const seq = ++seqRef.current;
    if (!previous) setHome((prev) => ({ ...prev, loading: true, error: '', siteId: '', siteName: '', categories: [], items: [], page: 1, hasMore: false, total: 0, categoryId: '', categoryName: '', parentId: '' }));
    if (!rpc || typeof rpc.filmHome !== 'function') { setHome((prev) => ({ ...prev, loading: false })); return undefined; }
    Promise.resolve().then(() => rpc.filmHome()).then(async (result) => {
      if (!alive || seq !== seqRef.current) return;
      const categories = Array.isArray(result?.categories) ? result.categories : [];
      const selected = categories.find(c => String(c.id) === session.pref(preference));
      if (selected) {
        const categoryId = String(selected.id);
        const page = await rpc.filmBrowse({ siteId: result.siteId, categoryId, page: 1 });
        result = { ...result, ...page, categories };
      }
      if (!alive || seq !== seqRef.current) return;
      const items = Array.isArray(result?.items) ? result.items : [];
      const categoryId = selected ? String(selected.id) : '';
      if (previous?.page > 1 && previous.categoryId === categoryId) {
        setHome(prev => ({ ...prev, categories, items: refreshRows(prev.items, items) }));
        return;
      }
      setHome({
        loading: false, error: '', siteId: result?.siteId || '', siteName: result?.siteName || '',
        categories: Array.isArray(result?.categories) ? result.categories : [], items,
        page: Number(result?.page) || 1, hasMore: result?.hasMore === true,
        total: Number(result?.total) || items.length, categoryId, categoryName: selected?.name ?? '',
        parentId: selected && selected.parent && String(selected.parent) !== '0' ? String(selected.parent) : categoryId,
      });
    }).catch((error) => {
      if (!alive || seq !== seqRef.current) return;
      if (!previous) setHome((prev) => ({ ...prev, loading: false, error: (error && error.message) || '加载失败' }));
    });
    return () => { alive = false; };
  }, [rpc, siteId, session, reloadToken]);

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
      const target = listKey(categoryId);
      if (session.fresh(target)) {
        setHome(session.read(target));
        return;
      }
      session.move(target, 0);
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
      h('div', { className: 'af-home-state' }, h(Controls.Spinner, { size: 22, color: 'var(--af-accent-bright)' }), h('span', null, '正在加载影视推荐…')));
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
    h('div', { className: 'af-home-scroll', ...scroll },
      h('div', { className: 'af-home-body' },
      home.loading
        ? h('div', { className: 'af-home-state' }, h(Controls.Spinner, { size: 22, color: 'var(--af-accent-bright)' }), h('span', null, `正在加载「${home.categoryName || '推荐'}」…`))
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
