// 音乐搜索、收藏、历史、队列与音源管理视图。
import * as React from 'react';
import * as Controls from 'controls';
import { Icon, EmptyState, TrackRow, ListColumns, LoadMore } from './shared.mjs';
import { PlaylistHome } from './playlist.mjs';

const h = React.createElement;

function SearchView({ player, rpc, session }) {
  const state = player.state;
  const snapshot = state.snapshot;
  if (!snapshot) {
    return h('div', { className: 'ac-empty' },
      h(Controls.Spinner, { size: 30, thickness: 3, color: 'var(--ac-primary)' }),
      h('div', { className: 'ac-empty-title' }, state.error || '正在连接音源服务…'),
      state.error ? h('button', { className: 'ac-btn ac-btn-primary', type: 'button', onClick: () => location.reload() }, h('span', null, '重新加载')) : null);
  }
  if (!state.resultKeyword && !state.searchPending && !state.searchError) {
    const active = snapshot.sources.find((item) => item.id === snapshot.activeSourceId);
    const platforms = Array.isArray(snapshot.platforms) ? snapshot.platforms : [];
    const playlistCapability = active?.kind === 'lx'
      ? platforms.find((platform) => platform?.playlists
        && Array.isArray(platform.playlists.groups) && platform.playlists.groups.length > 0
        && active.providers.some((provider) => provider.id === platform.id))
      : null;
    const playlistProvider = playlistCapability && active.providers.find((provider) => provider.id === playlistCapability.id);
    if (!playlistCapability || state.provider !== playlistCapability.id) return h(EmptyState, {
      title: '搜索歌曲', desc: '输入歌名、歌手或专辑，搜索当前平台的歌曲。',
      action: playlistCapability && h('button', {
        type: 'button', className: 'ac-btn ac-btn-ghost', onClick: () => player.setProvider(playlistCapability.id),
      }, '切换到' + (playlistProvider?.name || playlistCapability.id) + '浏览歌单'),
    });
    return h(PlaylistHome, {
      key: `${active.id}:${active.importedAt}:${playlistCapability.id}`, player, rpc, session,
      capability: { ...playlistCapability.playlists, id: playlistCapability.id },
    });
  }
  if (state.searchPending && state.result.length === 0) {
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

export { SearchView, FavoritesView, HistoryView, SourceManager, QueuePanel, MusicImport, ImportModal };
