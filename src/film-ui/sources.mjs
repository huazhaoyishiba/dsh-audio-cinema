import * as React from 'react';
import { AfIcon } from './shared.mjs';

const h = React.createElement;
/**
 * 进入站点管理时是否应直接展开导入表单。
 * 配置尚未读到、读取失败（快照为空）或确实没有站点时需要导入入口；
 * 已读到站点时只展示管理列表，不覆盖用户主动打开/收起的选择。
 */
export function shouldAutoOpenSiteImport(snapshot) {
  const sources = snapshot && Array.isArray(snapshot.sources) ? snapshot.sources : null;
  return !sources || sources.length === 0;
}

/** 站点管理页（设置面板内嵌）：只负责站点列表与导入/导出入口。 */
export function FilmSourcesManager({
  snap, snapshot, currentSite, confirmRemoveId, busyKey, importOpen, importBusy, exportBusy, canExportSites,
  importPane, onToggleImport, onExport, onSwitchSite, onToggleSite, onRemoveSite,
}) {
  const sites = snap.sources || [];
  const currentId = currentSite && currentSite.id ? currentSite.id : (snap.settings && snap.settings.currentSiteId);
  const maxSources = snap.limits && snap.limits.maxSources != null ? snap.limits.maxSources : 100;
  const rows = sites.map((site) => {
    const isCurrent = site.id === currentId;
    const confirming = confirmRemoveId === site.id;
    return h('div', { key: site.id, className: 'af-site' + (isCurrent ? ' is-current' : '') },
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
        site.supported && site.isActive && !isCurrent ? h('button', { className: 'af-btn is-ghost is-sm', type: 'button', disabled: busyKey === `cur:${site.id}`, onClick: () => onSwitchSite(site) },
          h(AfIcon, { name: 'check', size: 14 }), h('span', null, '设为当前')) : null,
        site.supported ? h('button', { className: `af-btn is-sm ${site.isActive ? 'is-ghost' : 'is-primary'}`, type: 'button', disabled: busyKey === `tog:${site.id}`, onClick: () => onToggleSite(site) },
          h('span', null, site.isActive ? '停用' : '启用')) : null,
        h('button', { className: `af-btn is-sm ${confirming ? 'is-danger' : 'is-ghost'}`, type: 'button', disabled: busyKey === `rm:${site.id}`, title: '移除站点', 'aria-label': (confirming ? '确认移除' : '移除站点') + site.name, onClick: () => onRemoveSite(site) },
          h(AfIcon, { name: 'trash', size: 14 }), h('span', null, confirming ? '确认移除' : '移除'))));
  });
  return h('div', { className: 'af-sources af-sources-embedded', 'data-film-manager': '' },
    h('div', { className: 'ac-manager-bar' },
      h('div', { className: 'ac-manager-summary' },
        h('strong', null, snapshot ? `已导入 ${sites.length} / ${maxSources} 个站点` : '影视站点')),
      h('div', { className: 'ac-manager-actions' },
        h('button', {
          className: 'af-btn is-ghost ac-manager-export', type: 'button', 'data-film-export': '',
          title: canExportSites ? `导出全部 ${sites.length} 个站点为 JSON` : '还没有可导出的站点',
          disabled: exportBusy || !canExportSites, onClick: onExport,
        }, h(AfIcon, { name: 'download', size: 15 }), h('span', null, exportBusy ? '导出中…' : '导出站点')),
        h('button', {
          className: `af-btn ac-manager-toggle ${importOpen ? 'is-ghost' : 'is-primary'}`, type: 'button',
          'data-film-import-toggle': '', 'aria-expanded': importOpen ? 'true' : 'false', disabled: importBusy,
          onClick: () => onToggleImport(!importOpen),
        }, h(AfIcon, { name: importOpen ? 'close' : 'plus', size: 16 }), h('span', null, importOpen ? '收起导入' : '导入站点')))),
    h('div', { className: 'ac-manager-scroll' },
      importOpen ? h('div', { className: 'ac-manager-import af-manager-import' }, importPane) : null,
      sites.length
        ? h('div', { className: 'af-site-list' }, rows)
        : snapshot && !importOpen ? h('div', { className: 'ac-manager-empty' }, '尚未导入影视站点。点击「导入站点」粘贴配置或选择 JSON 文件。') : null));
}
