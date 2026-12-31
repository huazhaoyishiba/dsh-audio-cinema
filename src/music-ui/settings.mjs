// 音乐与影视共用的设置面板：偏好、音源管理入口与开源致谢。
import * as React from 'react';
import * as Controls from 'controls';
import { Icon, QUALITY_LABELS, usePlayerTick } from './shared.mjs';
import { SourceManager } from './views.mjs';

const h = React.createElement;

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

export { SettingsPanel };
