import * as React from 'react';
import * as Controls from 'controls';
import { FilmHome } from './home.mjs';
import { AfIcon, Poster, EmptyState, ErrorState, ScrollMore } from './shared.mjs';

const h = React.createElement;
/** 合并影视搜索下一页结果：同一站点按影片 ID 去重追加，其它站点保持不变。 */
export function mergeFilmSearchResult(prev, next, nextPage) {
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

/** 影视搜索页与站点首页：只负责展示结果与转发查询/打开详情。 */
export function FilmSearchView({
  snap, searching, keyword, searchError, searchResult, page, searchingMore,
  session, rpc, currentSite, onOpenSettings, onRunSearch, onOpenDetail,
}) {
  if (searching) {
    return h('div', { className: 'af-state' }, h(Controls.Spinner, { size: 22, color: 'var(--af-accent-bright)' }), h('div', { className: 'af-state-text' }, `正在搜索「${keyword}」…`));
  }
  if (searchError) {
    const noSite = /站点源|站点源|站点「|暂不支持|未开启搜索|还没有/.test(searchError);
    const actions = [{ label: '重试', icon: 'refresh', onClick: () => onRunSearch(page) }];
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
      rpc, session, onOpen: onOpenDetail, siteId: currentSite?.id || '',
    });
  }
  const result = searchResult;
  const groups = Array.isArray(result.groups) ? result.groups : [];
  if (groups.length && groups.every((group) => !group.ok)) {
    return h(ErrorState, { title: '搜索没有完成', message: groups[0].error || '站点暂时无法搜索',
      actions: [{ label: '重试', icon: 'refresh', onClick: () => onRunSearch(1) }] });
  }
  if (!result.total) {
    return h('div', { className: 'af-search-result' },
      h(EmptyState, {
        icon: 'search', title: '没有找到相关影片',
        text: `站点里暂时搜不到「${result.keyword}」。换个关键词或减少错别字再试试，也可以切到「全部启用站点」扩大范围。`,
        actions: [{ label: '再搜一次', icon: 'refresh', onClick: () => onRunSearch(1) }, { label: '管理站点', icon: 'server', cls: 'is-ghost', onClick: () => { if (typeof onOpenSettings === 'function') onOpenSettings('sites'); } }],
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
        onClick: () => onOpenDetail(group.siteId, item.id),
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
      onLoad: () => onRunSearch(page + 1, undefined, { append: true }),
    }));
}
