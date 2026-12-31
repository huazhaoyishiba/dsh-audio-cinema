// 音乐与影视共用导航和导入控件。各模块负责自己的数据与请求。
// 本模块已迁移为标准 ES 模块：React 由宿主经 require('react') 提供，构建时由 esbuild 打包为独立控件模块。
import * as React from 'react';
import ClipLoader from 'react-spinners/esm/ClipLoader.js';

const h = React.createElement;
const useReactRef = React.useRef;

/** 统一加载指示器：来自 react-spinners 的 ClipLoader 组件，颜色与尺寸随宿主主题传入。 */
export function Spinner({ size = 18, color = 'currentColor', thickness, label = '', className = '', style }) {
  const cssOverride = {
    flexShrink: 0,
    ...(thickness ? { borderWidth: thickness } : {}),
    ...(style || {}),
  };
  const props = {
    loading: true,
    size,
    color,
    speedMultiplier: 0.9,
    className: `ac-ui-spinner${className ? ` ${className}` : ''}`,
    cssOverride,
  };
  if (label) {
    props.role = 'status';
    props['aria-label'] = label;
  } else {
    props['aria-hidden'] = true;
  }
  return h(ClipLoader, props);
}

const MESSAGE_KINDS = new Set(['ok', 'info', 'warn', 'error']);
const MESSAGE_DURATIONS = { ok: 3000, info: 3000, warn: 3800, error: 5000 };
const MESSAGE_LIMIT = 3;
const messageListeners = new Set();
const messageTimers = new Map();
let messageSeq = 0;
let messageItems = [];

function emitMessages() {
  for (const listener of [...messageListeners]) {
    try { listener(messageItems); } catch { /* 界面异常不影响后续提示 */ }
  }
}

function dropMessageTimer(id) {
  const timer = messageTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    messageTimers.delete(id);
  }
}

/** 全局轻提示：音乐、影视与设置管理页共用同一队列、样式和自动消失节奏。 */
export const message = {
  show(text, kind = 'info', options = {}) {
    const content = String(text ?? '').trim().slice(0, 320);
    if (!content) return '';
    const tone = MESSAGE_KINDS.has(kind) ? kind : 'info';
    const group = options && options.group ? String(options.group) : '';
    const id = `ac-message-${++messageSeq}`;
    if (group) {
      for (const item of messageItems) if (item.group === group) dropMessageTimer(item.id);
      messageItems = messageItems.filter((item) => item.group !== group);
    }
    messageItems = [...messageItems, { id, text: content, kind: tone, group }];
    while (messageItems.length > MESSAGE_LIMIT) dropMessageTimer(messageItems.shift().id);
    emitMessages();
    const duration = options && Number.isFinite(options.duration) && options.duration > 0
      ? options.duration
      : (MESSAGE_DURATIONS[tone] || 3000);
    const timer = setTimeout(() => {
      messageTimers.delete(id);
      message.dismiss(id);
    }, duration);
    messageTimers.set(id, timer);
    return id;
  },
  dismiss(id) {
    if (!id) return;
    dropMessageTimer(id);
    const next = messageItems.filter((item) => item.id !== id);
    if (next.length === messageItems.length) return;
    messageItems = next;
    emitMessages();
  },
  clear(group) {
    if (group === undefined || group === null || group === '') {
      if (!messageItems.length) return;
      for (const item of messageItems) dropMessageTimer(item.id);
      messageItems = [];
      emitMessages();
      return;
    }
    const key = String(group);
    const removed = messageItems.filter((item) => item.group === key);
    if (!removed.length) return;
    for (const item of removed) dropMessageTimer(item.id);
    messageItems = messageItems.filter((item) => item.group !== key);
    emitMessages();
  },
  subscribe(listener) {
    messageListeners.add(listener);
    return () => messageListeners.delete(listener);
  },
  get items() {
    return messageItems;
  },
};

/** 挂在应用根部的全局提示容器，所有页面与设置弹层共用。 */
export function MessageStack() {
  const [items, setItems] = React.useState(() => message.items);
  React.useEffect(() => {
    setItems(message.items);
    return message.subscribe(setItems);
  }, []);
  if (!items || !items.length) return null;
  return h('div', { className: 'ac-message-layer', 'aria-live': 'polite', 'data-message-layer': '' },
    items.map((item) => h('div', {
      key: item.id,
      className: `ac-message is-${item.kind}`,
      role: item.kind === 'error' ? 'alert' : 'status',
      'data-message-kind': item.kind,
    },
    h('span', { className: 'ac-message-mark', 'aria-hidden': 'true' }, item.kind === 'ok' ? '✓' : item.kind === 'error' ? '✕' : item.kind === 'warn' ? '!' : 'i'),
    h('span', { className: 'ac-message-text' }, item.text))));
}

/** 自定义下拉选择：键盘可选、点击外部关闭，设置面板内按可用高度选择展开方向。 */
export function Select({
  value, options, onChange, className = '', ariaLabel = '', title = '', disabled = false, align = 'right',
}) {
  const items = (options || []).map((item) => (item && typeof item === 'object' && 'value' in item ? item : { value: item, label: String(item) }));
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const wrapRef = React.useRef(null);
  const buttonRef = React.useRef(null);
  const listRef = React.useRef(null);
  const menuStyle = React.useRef(null);
  const currentIndex = items.findIndex((item) => item.value === value);
  const displayIndex = currentIndex >= 0 ? currentIndex : (items.length ? 0 : -1);
  const currentItem = displayIndex >= 0 ? items[displayIndex] : null;
  const disabledAll = !!disabled || !items.length;

  const closeList = (refocus) => {
    setOpen(false);
    setActive(-1);
    if (refocus) { try { buttonRef.current?.focus(); } catch { /* 忽略 */ } }
  };
  const openList = () => {
    if (disabledAll) return;
    const sheet = wrapRef.current?.closest('[data-settings-panel]');
    if (sheet) {
      const bounds = sheet.getBoundingClientRect();
      const rect = wrapRef.current.getBoundingClientRect();
      const below = bounds.bottom - rect.bottom - 12;
      const above = rect.top - bounds.top - 12;
      const up = below < Math.min(262, items.length * 32 + 12) && above > below;
      menuStyle.current = {
        maxHeight: Math.min(262, up ? above : below),
        ...(up ? { top: 'auto', bottom: 'calc(100% + 6px)' } : {}),
      };
    }
    setOpen(true);
    setActive(displayIndex);
  };
  const choose = (index) => {
    const item = items[index];
    if (!item || item.disabled) return;
    if (item.value !== value) { try { onChange?.(item.value); } catch { /* 交给调用方处理 */ } }
    closeList(true);
  };

  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      const wrap = wrapRef.current;
      const list = listRef.current;
      const target = event.target;
      if ((wrap && wrap.contains(target)) || (list && list.contains(target))) return;
      setOpen(false);
      setActive(-1);
    };
    const onScroll = (event) => {
      const list = listRef.current;
      const target = event.target;
      if (list && target && (target === list || (target.nodeType === 1 && list.contains(target)))) return;
      setOpen(false);
      setActive(-1);
    };
    const onResize = () => { setOpen(false); setActive(-1); };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  React.useEffect(() => {
    if (!open || active < 0) return;
    const list = listRef.current;
    if (!list || typeof list.querySelector !== 'function') return;
    const option = list.querySelector(`[data-select-index="${active}"]`);
    if (!option || typeof option.getBoundingClientRect !== 'function') return;
    // 只滚动菜单自身，避免 scrollIntoView 连带滚动设置面板/页面，触发“外部滚动就关闭”的逻辑。
    const listRect = list.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    if (optionRect.top < listRect.top) list.scrollTop -= (listRect.top - optionRect.top);
    else if (optionRect.bottom > listRect.bottom) list.scrollTop += (optionRect.bottom - listRect.bottom);
  }, [open, active]);

  const onKeyDown = (event) => {
    if (disabledAll) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { openList(); return; }
      setActive((previous) => {
        const total = items.length;
        if (!total) return -1;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        if (previous < 0) return step > 0 ? 0 : total - 1;
        return (previous + step + total) % total;
      });
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) openList();
      else if (active >= 0) choose(active);
    } else if (event.key === 'Escape') {
      if (open) { event.preventDefault(); event.stopPropagation(); closeList(true); }
    } else if (event.key === 'Tab') {
      if (open) closeList(false);
    }
  };

  return h('div', {
    ref: wrapRef, className: `ac-select${open ? ' is-open' : ''}${disabledAll ? ' is-disabled' : ''} ${className}`.trim(), onKeyDown,
  },
  h('button', {
    ref: buttonRef, type: 'button', className: 'ac-select-trigger', role: 'combobox', 'aria-haspopup': 'listbox',
    'aria-expanded': open, 'aria-label': ariaLabel || undefined, title: title || undefined, disabled: disabledAll,
    onClick: () => { if (open) closeList(false); else openList(); },
  },
  h('span', { className: 'ac-select-value' }, currentItem ? (currentItem.label ?? String(currentItem.value)) : '暂无选项'),
  h('span', { className: 'ac-select-caret', 'aria-hidden': 'true' }, h('svg', {
    viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
  }, h('path', { d: 'M6 9l6 6 6-6' })))),
  open ? h('div', {
    ref: listRef, style: menuStyle.current, className: `ac-select-menu is-${align === 'left' ? 'left' : 'right'}`, role: 'listbox', tabIndex: -1,
    'aria-label': ariaLabel || undefined, onMouseDown: (event) => event.preventDefault(),
  }, items.map((item, index) => h('button', {
    key: `${item.value}:${index}`, type: 'button', role: 'option', 'data-select-index': index,
    'aria-selected': index === displayIndex, disabled: !!item.disabled,
    className: `ac-select-option${index === displayIndex ? ' is-selected' : ''}${index === active ? ' is-active' : ''}`,
    onMouseEnter: () => setActive(index),
    onClick: () => choose(index),
  }, h('span', { className: 'ac-select-option-label' }, item.label ?? String(item.value)),
  h('span', { className: 'ac-select-check', 'aria-hidden': 'true' }, index === displayIndex ? '✓' : '')))) : null);
}

/** 随插件分发的开源致谢。法律声明全文见仓库根目录 NOTICE、LICENSE 与 vendor/hls.js.LICENSE。 */
export const OPEN_SOURCE_CREDITS = [
  {
    id: 'lx-music-desktop',
    name: '落雪音乐',
    package: 'lx-music-desktop',
    role: '音乐',
    license: 'Apache-2.0',
    description: '音乐曲库搜索、封面歌词、播放匹配与自定义源协议的移植和参考（已修改）。',
    url: 'https://github.com/lyswhut/lx-music-desktop',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
  },
  {
    id: 'zyfun',
    name: 'zyfun',
    package: 'Hiram-Wong/zyfun',
    role: '影视',
    license: 'AGPL-3.0',
    description: '影视站点配置格式与 T0 / T1 接口行为的兼容参考；独立实现，不包含其源码。',
    url: 'https://github.com/Hiram-Wong/zyfun',
    licenseUrl: 'https://www.gnu.org/licenses/agpl-3.0.html',
  },
  {
    id: 'hls.js',
    name: 'hls.js',
    package: 'video-dev/hls.js',
    role: '视频播放',
    license: 'Apache-2.0',
    description: 'HLS 视频播放引擎；原样内联进构建产物，版权与许可声明见随包 hls.js.LICENSE。',
    url: 'https://github.com/video-dev/hls.js',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
  },
  {
    id: 'netease-cloud-music-api',
    name: 'NeteaseCloudMusicApi',
    package: 'Binaryify/NeteaseCloudMusicApi',
    role: '音乐',
    license: 'MIT',
    description: '网易云 eapi 加密参数的生成方式参考。',
    url: 'https://github.com/Binaryify/NeteaseCloudMusicApi',
    licenseUrl: 'https://opensource.org/license/mit',
  },
];

/** 设置面板里的开源致谢页：每项列出名称、许可、用途，以及项目主页与许可证链接。 */
export function OpenSourceCredits({ Icon } = {}) {
  return h('div', { className: 'ac-credits', 'data-credits-list': '' },
    h('p', { className: 'ac-credits-intro' }, '音影院使用了以下开源项目，或参照了其公开实现。感谢作者与贡献者。'),
    h('div', { className: 'ac-credit-cards' }, OPEN_SOURCE_CREDITS.map((item) => h('article', {
      key: item.id, className: 'ac-credit-card', 'data-credit-project': item.id,
    },
    h('div', { className: 'ac-credit-head' },
      h('div', { className: 'ac-credit-identity' },
        h('h3', { className: 'ac-credit-name' }, item.name),
        h('span', { className: 'ac-credit-package' }, item.package),
        h('span', { className: 'ac-credit-role' }, item.role)),
      h('span', { className: 'ac-credit-license' }, item.license)),
    h('p', { className: 'ac-credit-desc' }, item.description),
    h('div', { className: 'ac-credit-links' },
      h('a', {
        className: 'ac-credit-link', href: item.url, target: '_blank', rel: 'noopener noreferrer',
        'aria-label': `${item.name} 项目主页（新窗口打开）`,
      }, h('span', null, '项目主页'), Icon ? h(Icon, { name: 'external', size: 13 }) : null),
      h('a', {
        className: 'ac-credit-link', href: item.licenseUrl, target: '_blank', rel: 'noopener noreferrer',
        'aria-label': `${item.name} 的 ${item.license} 许可证全文（新窗口打开）`,
      }, h('span', null, '许可证全文'), Icon ? h(Icon, { name: 'external', size: 13 }) : null))))),
    h('p', { className: 'ac-credits-note' }, '第三方项目的版权归其各自作者与贡献者所有。本插件的许可见随包 LICENSE 与 NOTICE；zyfun 仅作兼容参考，不代表存在官方关联。'));
}

export function Toolbar({
  Icon, film = false, onRefresh, view, onView, onSwitch, onOpenSettings, settingsOpen, sourceName,
  query, onQuery, onSearch, searching, inputRef, scopes, scope, onScope,
}) {
  const media = film ? '影视' : '音乐';
  const scopeLabel = film ? '搜索范围' : '搜索平台';
  const composingRef = useReactRef(false);
  const navigate = (key) => onView(view === key ? 'search' : key);
  const submit = (event) => {
    event.preventDefault();
    if (searching) return;
    if (sourceName) onSearch();
    else if (typeof onOpenSettings === 'function') onOpenSettings(film ? 'sites' : 'sources');
  };
  return h('header', { className: 'ac-toolbar' },
    h('div', { className: 'ac-modes', role: 'group', 'aria-label': '媒体类型' },
      [['music', '音乐'], ['film', '影视']].map(([key, label]) => {
        const selected = label === media;
        return h('button', {
          key, type: 'button', 'aria-pressed': selected, 'data-nav': key,
          title: selected ? '返回搜索' : '切换到' + label,
          onClick: selected ? () => onView('search') : onSwitch,
        }, h(Icon, { name: key, size: 17 }), label);
      })),
    h('form', { className: 'ac-search-form', role: 'search', onSubmit: submit },
      h(Icon, { name: 'search', size: 18 }),
      h('input', {
        ref: inputRef, className: 'ac-search-input', type: 'search', autoComplete: 'off', spellCheck: false,
        placeholder: film ? '搜索电影、剧集、动漫…' : '输入歌名、歌手或专辑，自动搜索…',
        'aria-label': film ? '搜索影视' : '搜索歌曲', value: query,
        onChange: (event) => onQuery(event.target.value, { composing: composingRef.current }),
        onCompositionStart: () => { composingRef.current = true; },
        onCompositionEnd: (event) => { composingRef.current = false; onQuery(event.target.value, { composing: false }); },
      }),
      sourceName && scopes.length > 0 ? h(Select, {
        className: 'ac-select-scope', value: scope,
        options: scopes.map((item) => ({ value: item.id, label: item.name })),
        onChange: (next) => onScope(next), ariaLabel: scopeLabel, title: scopeLabel,
        disabled: scopes.length === 1, align: 'right',
      }) : null,
      h('button', { className: 'ac-btn ac-btn-primary ac-search-submit', type: 'submit', disabled: searching || !sourceName }, '搜索')),
    h('nav', { className: 'ac-actions', 'aria-label': media + '导航' },
      [['favorites', '收藏', 'heart'], ['history', '历史', 'history']].map(([key, label, icon]) =>
        h('button', {
          key, type: 'button', 'data-nav': key, 'aria-current': view === key ? 'page' : undefined,
          title: label, 'aria-label': label, onClick: () => navigate(key),
        }, h(Icon, { name: icon, size: 18 }), h('span', { className: 'ac-action-text' }, label))),
      onRefresh && h('button', {
        type: 'button', title: '刷新当前列表', 'aria-label': '刷新当前列表', onClick: onRefresh,
      }, h(Icon, { name: 'refresh', size: 17 })),
      h('button', {
        className: 'ac-settings-trigger', type: 'button', title: '设置', 'aria-label': '打开设置',
        'aria-haspopup': 'dialog', 'aria-expanded': settingsOpen, 'aria-controls': 'ac-settings-panel',
        'data-settings-trigger': film ? 'film' : 'music', onClick: () => { if (typeof onOpenSettings === 'function') onOpenSettings('settings'); },
      }, h(Icon, { name: 'settings', size: 20 }))));
}

export function sourceFileError(file, film) {
  if (!(film ? /\.json$/i : /\.(js|json)$/i).test(file.name)) {
    return film ? '请选择 JSON 文件' : '请选择 JS 或 JSON 文件';
  }
  if (film) {
    if (file.size > 1024 * 1024) return '配置文件不能超过 1 MB';
    return '';
  }
  const isBackup = /\.json$/i.test(file.name);
  if (isBackup && file.size > 4 * 1024 * 1024) return '音源备份不能超过 4 MB';
  if (!isBackup && file.size > 512 * 1024) return '音源脚本不能超过 512 KB';
  return '';
}

/** 为导出的 JSON 生成带本地时间的稳定文件名。 */
export function exportFilename(kind, date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  const label = kind === 'sites' ? 'film-sites' : 'music-sources';
  return `audiocinema-${label}-${stamp}.json`;
}

/** 在浏览器中把导出内容保存为 JSON 文件。 */
export function downloadJsonFile(payload, filename) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('当前环境不支持文件下载');
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  try { link.click(); }
  finally {
    link.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch { /* 已释放 */ } }, 0);
  }
}

export function SourceImport({ Icon, film = false, busy, onSubmit }) {
  const [method, setMethod] = React.useState('file');
  const [url, setUrl] = React.useState('');
  const [text, setText] = React.useState('');
  const [file, setFile] = React.useState(null);
  const [reading, setReading] = React.useState(false);
  const input = React.useRef(null);
  const noun = film ? '站点' : '音源';
  const disabled = busy || reading;
  const selectFile = (next) => {
    if (!next || disabled) return;
    const validationError = sourceFileError(next, film);
    if (validationError) {
      setFile(null);
      message.show(validationError, 'error');
      return;
    }
    setFile(next);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (disabled) return;
    if (method === 'file') {
      if (!file) { input.current.click(); return; }
      setReading(true);
      let content;
      try { content = await file.text(); }
      catch { message.show('读取文件失败，请重新选择文件', 'error'); return; }
      finally { setReading(false); }
      if (!content.trim()) { message.show('文件内容为空', 'error'); return; }
      onSubmit({ text: content });
    } else if (method === 'url') {
      if (!url.trim()) { message.show(`请填写${noun}地址`, 'error'); return; }
      onSubmit({ url: url.trim() });
    } else if (text.trim()) {
      onSubmit({ text });
    } else message.show('请粘贴配置内容', 'error');
  };
  const action = disabled ? '正在导入…' : '导入' + noun;
  const field = method === 'file'
    ? h('div', {
      className: 'ac-drop', onDragOver: (event) => event.preventDefault(),
      onDrop: (event) => { event.preventDefault(); selectFile(event.dataTransfer.files[0]); },
    },
    h(Icon, { name: file ? 'check' : 'upload', size: 29 }),
    h('strong', null, file ? file.name : '拖放' + noun + '文件到这里'),
    h('small', null, film ? '支持 zyfun 站点 JSON 和完整备份' : '支持 .js 脚本和 .json 配置文件'),
    h('input', {
      type: 'file', hidden: true, ref: input, accept: film ? '.json' : '.js,.json',
      onChange: (event) => { selectFile(event.target.files[0]); event.target.value = ''; },
    }),
    h('div', { className: 'ac-drop-actions' },
      file ? h('button', { type: 'button', className: 'ac-btn ac-btn-ghost', disabled, onClick: () => input.current.click() }, '重新选择') : null,
      h('button', { className: 'ac-btn ac-btn-primary', disabled, type: 'submit' }, file ? action : '选择文件')))
    : h('div', { className: 'ac-fields' },
      method === 'url' ? h('input', {
        type: 'url', className: 'ac-input', value: url, required: true, 'aria-label': noun + '地址',
        placeholder: film ? '粘贴站点配置或 CMS 接口地址' : '粘贴落雪脚本或 JSON 配置地址',
        onChange: (event) => setUrl(event.target.value), autoComplete: 'off', spellCheck: false,
      }) : h('textarea', {
        className: 'ac-textarea', value: text, required: true, 'aria-label': '配置内容',
        placeholder: film ? '粘贴 zyfun 站点配置或完整备份' : '粘贴落雪音乐自定义源脚本或 JSON 配置',
        onChange: (event) => setText(event.target.value), spellCheck: false,
      }),
      h('button', { type: 'submit', className: 'ac-btn ac-btn-primary', disabled }, action));
  return h('section', { className: 'ac-import' },
    h('h2', null, film ? '导入影视站点' : '导入音源'),
    h('p', null, film ? '导入 zyfun 站点配置后，即可按站点搜索影视。' : '导入落雪音乐自定义源后，即可搜索和播放歌曲。'),
    h('div', { className: 'ac-methods', role: 'group', 'aria-label': '导入方式' },
      [['file', '本地文件'], ['url', '在线地址'], ['text', '粘贴内容']].map(([key, label]) =>
        h('button', { type: 'button', key, disabled, 'aria-pressed': method === key, onClick: () => setMethod(key) }, label))),
    h('form', { onSubmit: submit }, field),
    h('small', null, film ? '支持 T0 XML 和 T1 JSON 接口' : '仅导入可信来源的脚本，配置保存在本机。'));
}

/** 切换媒体类型前的确认弹框：默认聚焦「取消」，Esc / 点击遮罩取消，Tab 在两个按钮间循环。 */
export function ConfirmDialog({
  open, title, message, media, confirmText = '切换', cancelText = '取消', onConfirm, onCancel,
}) {
  const dialogRef = useReactRef(null);
  const cancelRef = useReactRef(null);
  const confirmRef = useReactRef(null);
  const cancelHandlerRef = useReactRef(onCancel);
  cancelHandlerRef.current = onCancel;

  React.useEffect(() => {
    if (!open) return undefined;
    const earlier = typeof document !== 'undefined' ? document.activeElement : null;
    let frame = null;
    const focusCancel = () => { try { cancelRef.current?.focus(); } catch { /* 忽略 */ } };
    if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(focusCancel);
    else focusCancel();
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancelHandlerRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const first = cancelRef.current;
      const last = confirmRef.current;
      if (!first || !last) return;
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      if (event.shiftKey && (active === first || active === dialogRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey, true);
      try { if (earlier && earlier.isConnected && typeof earlier.focus === 'function') earlier.focus(); } catch { /* 忽略 */ }
    };
  }, [open]);

  if (!open) return null;
  return h('div', { className: 'ac-confirm-layer', 'data-switch-confirm': '' },
    h('div', { className: 'ac-confirm-backdrop', 'aria-hidden': 'true', onClick: () => onCancel?.() }),
    h('section', {
      ref: dialogRef, className: 'ac-confirm-dialog', role: 'alertdialog', 'aria-modal': 'true',
      'aria-labelledby': 'ac-confirm-title', 'aria-describedby': media ? 'ac-confirm-desc ac-confirm-media' : 'ac-confirm-desc', tabIndex: -1,
    },
    h('h2', { id: 'ac-confirm-title', className: 'ac-confirm-title' }, title),
    h('p', { id: 'ac-confirm-desc', className: 'ac-confirm-message' }, message),
    media && h('div', { id: 'ac-confirm-media', className: 'ac-confirm-media' },
      h('div', { className: 'ac-confirm-art', 'aria-hidden': true }, media.artwork),
      h('div', { className: 'ac-confirm-info' },
        h('strong', { title: media.name }, media.name),
        media.subtitle && h('span', { title: media.subtitle }, media.subtitle)),
      h('span', { className: 'ac-confirm-wave', 'aria-hidden': true }, h('i'), h('i'), h('i'), h('i'))),
    h('div', { className: 'ac-confirm-actions' },
      h('button', { ref: cancelRef, type: 'button', className: 'ac-confirm-btn', onClick: () => onCancel?.() }, cancelText),
      h('button', { ref: confirmRef, type: 'button', className: 'ac-confirm-btn is-primary', onClick: () => onConfirm?.() }, confirmText))));
}
