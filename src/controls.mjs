// 音乐与影视共用导航和导入控件。各模块负责自己的数据与请求。
const h = React.createElement;
const useReactRef = React.useRef;

/** 自定义下拉选择（组件库风格 popover）：键盘可选、点击外部关闭、fixed 定位不被滚动容器裁切。 */
export function Select({
  value, options, onChange, className = '', ariaLabel = '', title = '', disabled = false, align = 'right',
}) {
  const items = (options || []).map((item) => (item && typeof item === 'object' && 'value' in item ? item : { value: item, label: String(item) }));
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(-1);
  const wrapRef = React.useRef(null);
  const buttonRef = React.useRef(null);
  const listRef = React.useRef(null);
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
    ref: listRef, className: `ac-select-menu is-${align === 'left' ? 'left' : 'right'}`, role: 'listbox', tabIndex: -1,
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

export function Toolbar({
  Icon, film = false, view, onView, onSwitch, onOpenSettings, settingsOpen, sourceName,
  query, onQuery, onSearch, searching, inputRef, scopes, scope, onScope,
}) {
  const sourceLabel = film ? '站点' : '音源';
  const media = film ? '影视' : '音乐';
  const scopeLabel = film ? '搜索范围' : '搜索平台';
  const composingRef = useReactRef(false);
  const navigate = (key) => onView(view === key ? 'search' : key);
  const submit = (event) => {
    event.preventDefault();
    if (searching) return;
    if (sourceName) onSearch();
    else onView('sources');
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
      [['favorites', '收藏', 'heart'], ['history', '历史', 'history'], ['sources', sourceLabel, film ? 'server' : 'database']].map(([key, label, icon]) =>
        h('button', {
          key, type: 'button', 'data-nav': key, 'aria-current': view === key ? 'page' : undefined,
          title: key === 'sources' && sourceName ? '当前' + label + '：' + sourceName : label,
          'aria-label': label, onClick: () => navigate(key),
        }, h(Icon, { name: icon, size: 18 }), h('span', { className: 'ac-action-text' }, label))),
      h('button', {
        className: 'ac-settings-trigger', type: 'button', title: '设置', 'aria-label': '打开设置',
        'aria-haspopup': 'dialog', 'aria-expanded': settingsOpen, 'aria-controls': 'ac-settings-panel',
        'data-settings-trigger': film ? 'film' : 'music', onClick: onOpenSettings,
      }, h(Icon, { name: 'settings', size: 20 }))));
}

export function sourceFileError(file, film) {
  if (!(film ? /\.json$/i : /\.(js|json)$/i).test(file.name)) {
    return film ? '请选择 JSON 文件' : '请选择 JS 或 JSON 文件';
  }
  if (file.size > (film ? 1024 : 512) * 1024) {
    return film ? '配置文件不能超过 1 MB' : '音源文件不能超过 512 KB';
  }
  return '';
}

export function SourceImport({ Icon, film = false, busy, error, onSubmit }) {
  const [method, setMethod] = React.useState('file');
  const [url, setUrl] = React.useState('');
  const [text, setText] = React.useState('');
  const [file, setFile] = React.useState(null);
  const [reading, setReading] = React.useState(false);
  const [localError, setLocalError] = React.useState('');
  const [submitted, setSubmitted] = React.useState(false);
  const input = React.useRef(null);
  const message = localError || (submitted && error);
  const clearError = () => { setLocalError(''); setSubmitted(false); };
  const noun = film ? '站点' : '音源';
  const disabled = busy || reading;
  const selectFile = (next) => {
    if (!next || disabled) return;
    setSubmitted(false);
    const validationError = sourceFileError(next, film);
    setLocalError(validationError);
    setFile(validationError ? null : next);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (disabled) return;
    setLocalError('');
    setSubmitted(true);
    if (method === 'file') {
      if (!file) { input.current.click(); return; }
      setReading(true);
      let content;
      try { content = await file.text(); }
      catch { setLocalError('读取文件失败，请重新选择文件'); return; }
      finally { setReading(false); }
      if (!content.trim()) { setLocalError('文件内容为空'); return; }
      onSubmit({ text: content });
    } else if (method === 'url') {
      onSubmit({ url: url.trim() });
    } else if (text.trim()) {
      onSubmit({ text });
    } else setLocalError('请粘贴配置内容');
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
        onChange: (event) => { clearError(); setUrl(event.target.value); }, autoComplete: 'off', spellCheck: false,
      }) : h('textarea', {
        className: 'ac-textarea', value: text, required: true, 'aria-label': '配置内容',
        placeholder: film ? '粘贴 zyfun 站点配置或完整备份' : '粘贴落雪音乐自定义源脚本或 JSON 配置',
        onChange: (event) => { clearError(); setText(event.target.value); }, spellCheck: false,
      }),
      h('button', { type: 'submit', className: 'ac-btn ac-btn-primary', disabled }, action));
  return h('section', { className: 'ac-import' },
    h('h2', null, film ? '导入影视站点' : '导入音源'),
    h('p', null, film ? '导入 zyfun 站点配置后，即可按站点搜索影视。' : '导入落雪音乐自定义源后，即可搜索和播放歌曲。'),
    h('div', { className: 'ac-methods', role: 'group', 'aria-label': '导入方式' },
      [['file', '本地文件'], ['url', '在线地址'], ['text', '粘贴内容']].map(([key, label]) =>
        h('button', { type: 'button', key, disabled, 'aria-pressed': method === key, onClick: () => { setMethod(key); clearError(); } }, label))),
    h('form', { onSubmit: submit }, field),
    message ? h('div', { className: 'ac-import-error', role: 'alert' }, message) : null,
    h('small', null, film ? '支持 T0 XML 和 T1 JSON 接口' : '仅导入可信来源的脚本，配置保存在本机。'));
}
