import test from 'node:test';
import assert from 'node:assert/strict';

// 和宿主相同，先提供 React 再加载界面模块。只记录元素和事件，不挂载 DOM。
globalThis.React = {
  createElement(type, props, ...children) { return { type, props, children: children.flat() }; },
  useRef(value) { return { current: value }; },
};
const { Toolbar, sourceFileError } = await import('../src/controls.mjs');
delete globalThis.React;

for (const film of [false, true]) {
  const module = film ? '影视' : '音乐';
  test(module + '顶部菜单可切换模块、进入管理、返回搜索并提交查询', () => {
    const actions = [];
    const [modes, form, nav] = Toolbar({
      film, view: 'favorites', sourceName: '示例', scopes: [],
      onView: view => actions.push(view), onSwitch: () => actions.push('switch'),
      onSearch: () => actions.push('submit'), onOpenSettings: () => actions.push('settings'),
    }).children;
    const button = (group, key) => group.children.find(item => item.props['data-nav'] === key).props;
    const current = button(modes, film ? 'film' : 'music');
    assert.equal(current['aria-pressed'], true);
    current.onClick();
    button(modes, film ? 'music' : 'film').onClick();
    assert.equal(button(nav, 'favorites')['aria-current'], 'page');
    button(nav, 'favorites').onClick();
    button(nav, 'history').onClick();
    assert.equal(button(nav, 'sources')['aria-label'], film ? '站点' : '音源');
    button(nav, 'sources').onClick();
    nav.children.find(item => item.props['data-settings-trigger']).props.onClick();
    form.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(actions, ['search', 'switch', 'search', 'history', 'sources', 'settings', 'submit']);
  });
}

test('站点只接受 JSON，落雪脚本仅在音乐中可选，两者分别校验文件上限', () => {
  const file = { name: 'source.JS', size: 512 * 1024 };
  assert.equal(sourceFileError(file, false), '');
  assert.match(sourceFileError(file, true), /JSON/);
  assert.match(sourceFileError({ ...file, name: 'source.js.txt' }, false), /JS/);
  assert.match(sourceFileError({ ...file, size: file.size + 1 }, false), /512 KB/);
  const sites = { name: 'sites.json', size: 1024 * 1024 };
  assert.equal(sourceFileError(sites, true), '');
  assert.match(sourceFileError({ ...sites, size: sites.size + 1 }, true), /1 MB/);
});
