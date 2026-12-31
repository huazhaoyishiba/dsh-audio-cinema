// 音乐歌单：分类筛选、卡片/列表目录、歌单详情。
import { lifetime, refreshRows } from '../session/store.mjs';
import { useScroll } from '../session/scroll.mjs';
import * as React from 'react';
import * as Controls from 'controls';
import { Icon, TrackCover, EmptyState, TrackRow, ListColumns, LoadMore } from './shared.mjs';

const h = React.createElement;

function sortPlaylists(items, basis) {
  const list = [...items];
  if (basis === 'plays') list.sort((a, b) => b.plays - a.plays);
  else if (basis === 'id') list.sort((a, b) => Number(b.id) - Number(a.id));
  return list;
}

function PlaylistMenu({ capability, tag, sortId, onTag, onSort, layout, onLayout }) {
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
      (capability.groups || []).map((group) => h('section', { key: group.label },
        h('h3', null, group.label), h('div', null, group.tags.map(chip))))),
    (capability.sorts || []).map((sort) => h('button', {
      key: sort.id, type: 'button', 'aria-pressed': sort.id === sortId, title: sort.title || sort.label,
      onClick: () => { setOpen(false); onSort(sort.id); },
    }, sort.label)),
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

function PlaylistDetail({ item, rpc, player, back, capability, session }) {
  const key = 'music:list:tracks:' + JSON.stringify([capability.id, item.id]);
  const cached = session.read(key);
  const [page, setPage] = React.useState(cached?.page ?? 1);
  const [attempt, retry] = React.useReducer((n) => n + 1, 0);
  const [result, setResult] = React.useState(cached ?? { tracks: [], loading: true });
  const scroll = useScroll(session, key, !!result.tracks.length);
  React.useEffect(() => {
    if (result.page && !result.loading && !result.error) session.save(key, result, lifetime.detail);
  }, [session, key, result]);
  React.useEffect(() => {
    const previous = session.read(key);
    const restoring = previous?.page === page && !attempt;
    if (restoring && session.fresh(key)) return;
    let alive = true;
    if (!restoring) setResult((prev) => ({ ...prev, loading: true, error: '' }));
    rpc.playlistTracks({ id: item.id, page: restoring ? 1 : page, provider: capability.id }).then(({ tracks, hasMore }) => {
      if (!alive) return;
      setResult((prev) => {
        if (restoring && previous.page > 1) return { ...prev, tracks: refreshRows(prev.tracks, tracks, player.keyOf) };
        const list = page === 1 ? [] : prev.tracks;
        const seen = new Set(list.map(player.keyOf));
        const extra = tracks.filter((track) => !seen.has(player.keyOf(track)));
        return { page, tracks: list.concat(extra), hasMore: hasMore && extra.length > 0, loading: false };
      });
    }).catch((error) => {
      if (alive && !restoring) setResult((prev) => ({ ...prev, loading: false, error: error.message || '网络错误' }));
    });
    return () => { alive = false; };
  }, [rpc, player, item.id, capability.id, page, attempt, session, key]);
  const { tracks, loading, error, hasMore } = result;
  return h('div', { className: 'ac-playlist-detail' },
    h('div', { className: 'ac-list-head' },
      h('button', { type: 'button', className: 'ac-playlist-back', onClick: back }, h(Icon, { name: 'arrowLeft', size: 14 }), '返回歌单'),
      h('span', { title: item.name }, item.name), h('span', { className: 'ac-list-count' }, item.total + ' 首')),
    h('div', { className: 'ac-view', ...scroll },
      tracks.length > 0 && h(React.Fragment, null, h(ListColumns),
        h('div', { className: 'ac-list' }, tracks.map((track, index) =>
          h(TrackRow, { key: player.keyOf(track) + ':' + index, player, track, index, list: tracks, variant: 'playlist' })))),
      !tracks.length || error ? h(PlaylistStatus, { loading, error, retry, empty: '歌单暂无曲目' })
        : h(LoadMore, { hasMore, loading, itemCount: tracks.length, onLoad: () => setPage(page + 1) })));
}

function PlaylistCatalog({ rpc, capability, tag, sortId, layout, onSelect, session, visible }) {
  const key = 'music:list:catalog:' + JSON.stringify([capability.id, tag.id]);
  const [result, setResult] = React.useState(() => session.read(key) ?? {
    loading: true, loadingMore: false, items: [], page: 0, hasMore: false, total: 0, error: '', moreError: '',
  });
  const [attempt, retry] = React.useReducer((n) => n + 1, 0);
  const scroll = useScroll(session, key + ':' + sortId + ':' + layout, visible && !!result.items.length);
  React.useEffect(() => {
    if (result.page && !result.loadingMore && !result.moreError) session.save(key, result, lifetime.list);
  }, [session, key, result]);
  const generationRef = React.useRef(0);
  const busyMoreRef = React.useRef(false);
  // 等新页提交到界面后再解锁，避免滚动和尺寸事件用旧页码重复请求。
  React.useLayoutEffect(() => {
    if (!result.loadingMore) busyMoreRef.current = false;
  }, [result]);
  const sort = (capability.sorts || []).find((item) => item.id === sortId) || (capability.sorts || [])[0] || null;
  const basis = sort?.basis || '';
  const basisRef = React.useRef(basis);
  basisRef.current = basis;

  // 只有用户切换排序时才重排当前已加载列表；分页追加只排序新页并接在末尾，避免已有行移动造成滚动跳动。
  React.useEffect(() => {
    setResult((prev) => {
      if (!prev.items.length || prev.basis === basis) return prev;
      return { ...prev, basis, items: sortPlaylists(prev.items, basis) };
    });
  }, [basis]);

  React.useEffect(() => {
    const generation = ++generationRef.current;
    busyMoreRef.current = false;
    const previous = session.read(key);
    if (!attempt && session.fresh(key)) return () => { generationRef.current += 1; };
    if (!previous) setResult({ loading: true, loadingMore: false, items: [], page: 0, hasMore: false, total: 0, error: '', moreError: '' });
    rpc.playlists({ id: tag.id, page: 1, provider: capability.id }).then((data) => {
      if (generation !== generationRef.current) return;
      const items = Array.isArray(data?.items) ? data.items : [];
      if (previous?.page > 1) {
        setResult(prev => ({ ...prev, items: refreshRows(prev.items, items) }));
        return;
      }
      setResult({
        loading: false, loadingMore: false, basis: basisRef.current, items: sortPlaylists(items, basisRef.current),
        page: Number(data?.page) || 1,
        hasMore: data?.hasMore === true && items.length > 0,
        total: Math.max(0, Number(data?.total) || 0),
        error: '', moreError: '',
      });
    }).catch((error) => {
      if (generation !== generationRef.current) return;
      if (!previous) setResult((prev) => ({ ...prev, loading: false, items: [], page: 0, hasMore: false, error: error?.message || '网络错误' }));
    });
    return () => {
      generationRef.current += 1;
      busyMoreRef.current = false;
    };
  }, [rpc, tag.id, capability.id, attempt, session, key]);

  const loadMore = () => {
    if (busyMoreRef.current || result.loading || result.loadingMore || !result.hasMore) return;
    busyMoreRef.current = true;
    // 用户已经开始翻页时，较晚返回的后台首页更新不能覆盖追加数据。
    const generation = ++generationRef.current;
    const nextPage = (Number(result.page) || 0) + 1;
    setResult((prev) => ({ ...prev, loadingMore: true, moreError: '' }));
    rpc.playlists({ id: tag.id, page: nextPage, provider: capability.id }).then((data) => {
      if (generation !== generationRef.current) return;
      const incoming = Array.isArray(data?.items) ? data.items : [];
      setResult((prev) => {
        const seen = new Set(prev.items.map((item) => item.id));
        const fresh = incoming.filter((item) => !seen.has(item.id));
        const merged = [...prev.items, ...sortPlaylists(fresh, basisRef.current)];
        return {
          ...prev,
          loadingMore: false,
          items: merged,
          page: Math.max(Number(data?.page) || nextPage, nextPage),
          hasMore: data?.hasMore === true && incoming.length > 0,
          total: Math.max(0, Number(data?.total) || prev.total),
          moreError: '',
        };
      });
    }).catch((error) => {
      if (generation !== generationRef.current) return;
      setResult((prev) => ({ ...prev, loadingMore: false, moreError: error?.message || '网络错误' }));
    });
  };

  if (!result.items.length) return h(PlaylistStatus, { ...result, retry, empty: '该分类暂无歌单' });
  const cards = layout === 'grid';
  const loadedCount = result.items.length;
  return h('div', { className: 'ac-view ac-catalog' + (cards ? ' ac-catalog-grid' : ''), key: sortId + layout, ...scroll },
    !cards && h('div', { className: 'ac-catalog-labels' }, h('span', null, '歌单名称'), h('span', null, '创建者'), h('span', null, '歌曲'), h('span', null, '播放量')),
    result.items.map((item) => {
      const plays = item.plays >= 10000 ? +(item.plays / 10000).toFixed(1) + ' 万' : item.plays;
      return h('button', {
        type: 'button', className: cards ? 'ac-playlist-card' : 'ac-playlist-row',
        key: item.id, onClick: () => { scroll.onScroll(); onSelect(item); }, title: item.name,
      }, cards ? h('div', { className: 'ac-card-art' },
        h(TrackCover, { track: item }),
        h('span', { className: 'ac-card-plays', 'aria-label': '播放量 ' + plays }, h(Icon, { name: 'headphones', size: 13 }), plays))
        : h(TrackCover, { track: item }),
      h('strong', null, item.name), h('span', { className: 'ac-card-creator' }, item.creator || '—'),
      h('span', null, item.total + ' 首'), !cards && h('span', null, plays),
      !cards && h(Icon, { name: 'chevronDown', size: 14 }));
    }),
    result.moreError
      ? h('div', { className: 'ac-catalog-more-error', role: 'alert' },
          h('span', null, '加载更多失败：' + result.moreError),
          h('button', { type: 'button', className: 'ac-btn ac-btn-ghost ac-btn-sm', onClick: loadMore }, '重试'))
      : null,
    h(LoadMore, {
      hasMore: result.hasMore && !result.moreError,
      loading: result.loadingMore,
      itemCount: loadedCount,
      onLoad: loadMore,
    }));
}

function PlaylistHome({ rpc, player, capability, session }) {
  const key = 'music:home:' + JSON.stringify([player.state.snapshot.activeSourceId, capability.id]);
  const selected = session.pref(key) ?? {};
  const defaultTag = capability.groups?.[0]?.tags?.[0] || { id: '', name: '' };
  const [layout, setLayout] = React.useState(selected.layout === 'list' ? 'list' : 'grid');
  const [tag, setTag] = React.useState(() => capability.groups.flatMap(group => group.tags).find(t => t.id === selected.tag) ?? defaultTag);
  const [sortId, setSortId] = React.useState(capability.sorts?.find(s => s.id === selected.sortId)?.id || capability.defaultSort || capability.sorts?.[0]?.id || '');
  const [detail, setDetail] = React.useState(session.read(key) ?? null);
  React.useEffect(() => { session.remember(key, { layout, tag: tag.id, sortId }); }, [session, key, layout, tag, sortId]);
  React.useEffect(() => { session.save(key, detail); }, [session, key, detail]);
  return h('div', { className: 'ac-playlist-home' },
    h(PlaylistMenu, {
      capability, tag, sortId, layout, onLayout: detail ? null : setLayout,
      onTag: (item) => { setDetail(null); setTag(item?.id ? item : defaultTag); },
      onSort: (id) => { setDetail(null); setSortId(id); },
    }),
    h('div', { className: 'ac-playlist-body', hidden: !!detail },
      h(PlaylistCatalog, { key: tag.id, visible: !detail, rpc, session, capability, tag, sortId, layout, onSelect: setDetail })),
    detail && h(PlaylistDetail, { item: detail, rpc, session, player, capability, back: () => setDetail(null) }));
}

export { PlaylistHome };
