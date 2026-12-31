import test from 'node:test';
import assert from 'node:assert/strict';
import { loadControlsModule } from './helpers/load-controls.mjs';
import { loadUiModule } from './helpers/load-ui.mjs';

// 只展开与设置相关的组件，不运行浏览器副作用。根组件的状态保留到下一次渲染。
const slots = [];
let index = 0;
globalThis.React = {
  memo: component => component,
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) { return { type, props, children: children.flat() }; },
  useRef: current => ({ current }),
  useEffect() {},
  useCallback: fn => fn,
  useReducer: (_, value) => [value, () => {}],
  useState(initial) {
    const id = index++;
    if (!(id in slots)) slots[id] = initial;
    return [slots[id], next => { slots[id] = next; }];
  },
};
globalThis.Controls = await loadControlsModule();
globalThis.FilmPlayer = await import('../src/film-player.mjs');
globalThis.FilmUI = await import('../src/film-ui.mjs');
const { CinemaApp } = await loadUiModule();

function flatten(node) {
  if (!node?.children) return [];
  return [node, ...node.children.flatMap(flatten)];
}

function openSettings(surface, filmState) {
  slots.length = 0;
  const player = { state: { snapshot: { sources: [] } } };
  const render = () => { index = 0; return CinemaApp({ player }); };
  const shell = render().children[0].children[0];
  if (surface === 'film') shell.props.onOpenFilm();
  shell.props.onOpenSettings();
  return () => {
    const root = render();
    assert.equal(root.props['data-surface'], surface);
    const film = root.children.find(child => child?.type === FilmUI.FilmApp);
    const tree = flatten(film.type(film.props));
    assert.equal(tree.some(node => node.type === 'video'), surface === 'film');
    const settings = tree.find(node => node.props?.film?.changeScope);
    return flatten(settings.type({ ...settings.props, film: { ...settings.props.film, ...filmState } }));
  };
}

for (const surface of ['music', 'film']) {
  test(surface + ' 打开同一个设置面板，不指定默认站点时使用首个可用站点', () => {
    const snapshot = { sources: [{ id: 'a', name: '示例站点', supported: true, isActive: true }] };
    const panel = openSettings(surface, { snapshot })();
    assert.deepEqual(panel.filter(node => node.type === Controls.Select).map(node => node.props.ariaLabel),
      ['音乐音质', '影视搜索范围', '当前影视站点']);
    assert.equal(panel.find(node => node.props?.ariaLabel === '当前影视站点').props.value, 'a');
    assert.equal(panel.filter(node => node.props?.role === 'switch').length, 1);
    assert.deepEqual(panel.map(node => node.props?.['data-setting-block']).filter(Boolean), ['music-sources', 'film-sites']);
  });
}

for (const [label, filmState] of [
  ['首次使用', { snapshot: { sources: [] } }],
  ['读取中', { snapshot: null }],
  ['读取失败', { snapshot: null, fatal: '服务暂不可用' }],
]) {
  test(label + '时从设置的两个站点入口都能直接打开导入表单', () => {
    for (const action of ['import-site', 'sites']) {
      const render = openSettings('music', filmState);
      const panel = render();
      assert.equal(panel.some(node => node.props?.ariaLabel === '当前影视站点'), false);
      const button = panel.find(node => node.props?.['data-setting-action'] === action);
      assert.ok(button && !button.props.disabled);
      button.props.onClick({ currentTarget: { dataset: { settingAction: action } } });
      const manager = render();
      assert.ok(manager.some(node => node.type === Controls.SourceImport && node.props.film));
      assert.equal(manager.some(node => node.props?.role === 'alert'), !!filmState.fatal);
    }
  });
}

test('站点导入自动展开策略：读取中、读取失败或空配置展开，已有站点不强制展开', () => {
  assert.equal(FilmUI.shouldAutoOpenSiteImport(null), true);
  assert.equal(FilmUI.shouldAutoOpenSiteImport({}), true);
  assert.equal(FilmUI.shouldAutoOpenSiteImport({ sources: [] }), true);
  assert.equal(FilmUI.shouldAutoOpenSiteImport({ sources: [{ id: 'site-a' }] }), false);
});
