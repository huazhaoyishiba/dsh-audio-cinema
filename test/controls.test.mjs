import test from 'node:test';
import assert from 'node:assert/strict';

// 和宿主相同，先提供 React 再加载界面模块。只记录元素和事件，不挂载 DOM。
globalThis.React = {
  createElement(type, props, ...children) { return { type, props, children: children.flat() }; },
  useRef(value) { return { current: value }; },
};
const { Toolbar, sourceFileError, ConfirmDialog, OpenSourceCredits, OPEN_SOURCE_CREDITS } = await import('../src/controls.mjs');
delete globalThis.React;

for (const film of [false, true]) {
  const module = film ? '影视' : '音乐';
  test(module + '顶部菜单可切换模块、进入收藏历史/设置并提交查询', () => {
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
    assert.equal(nav.children.some(item => item.props['data-nav'] === 'sources'), false, '音源/站点不再占顶部导航');
    assert.equal(form.children.find(item => item?.type === 'button').props.disabled, false);
    nav.children.find(item => item.props['data-settings-trigger']).props.onClick();
    form.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(actions, ['search', 'switch', 'search', 'history', 'settings', 'submit']);
  });

  test(module + '没有可用来源时提交查询会引导到设置内管理', () => {
    const actions = [];
    const [, form] = Toolbar({
      film, view: 'search', sourceName: '', scopes: [],
      onView: () => {}, onSwitch: () => {}, onQuery: () => {}, onSearch: () => actions.push('submit'),
      onOpenSettings: pane => actions.push(pane),
    }).children;
    assert.equal(form.children.find(item => item?.type === 'button').props.disabled, true);
    form.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(actions, [film ? 'sites' : 'sources']);
  });
}

test('开源致谢列出落雪音乐、zyfun 等第三方项目的许可、用途与来源链接', () => {
  const tree = OpenSourceCredits({ Icon: ({ name, size }) => ({ type: 'icon', name, size }) });
  assert.equal(tree.props['data-credits-list'], '');
  assert.deepEqual(OPEN_SOURCE_CREDITS.map((item) => item.id), ['lx-music-desktop', 'zyfun', 'hls.js', 'netease-cloud-music-api']);

  const lx = OPEN_SOURCE_CREDITS.find((item) => item.id === 'lx-music-desktop');
  assert.equal(lx.name, '落雪音乐');
  assert.equal(lx.license, 'Apache-2.0');
  assert.match(lx.description, /移植/);
  assert.match(lx.url, /^https:\/\/github\.com\/lyswhut\/lx-music-desktop$/);

  const zyfun = OPEN_SOURCE_CREDITS.find((item) => item.id === 'zyfun');
  assert.equal(zyfun.license, 'AGPL-3.0');
  assert.match(zyfun.description, /独立实现/);
  assert.match(zyfun.description, /不包含其源码/);
  assert.doesNotMatch(zyfun.description, /基于|官方/);
  assert.match(zyfun.url, /^https:\/\/github\.com\/Hiram-Wong\/zyfun$/);

  const cards = tree.children[1];
  assert.equal(cards.props.className, 'ac-credit-cards');
  assert.equal(cards.children.length, OPEN_SOURCE_CREDITS.length);
  for (const [index, card] of cards.children.entries()) {
    const item = OPEN_SOURCE_CREDITS[index];
    assert.equal(card.props['data-credit-project'], item.id);
    const [head, desc, links] = card.children;
    assert.equal(head.children[0].children[0].children[0], item.name);
    assert.equal(head.children[1].children[0], item.license);
    assert.equal(desc.children[0], item.description);
    const [repoLink, licenseLink] = links.children;
    for (const link of [repoLink, licenseLink]) {
      assert.equal(link.props.target, '_blank');
      assert.match(link.props.rel, /noopener/);
      assert.match(link.props.href, /^https:\/\//);
    }
    assert.equal(repoLink.props.href, item.url);
    assert.equal(licenseLink.props.href, item.licenseUrl);
    assert.equal(repoLink.children[1].props.name, 'external');
    assert.equal(repoLink.children[1].props.size, 13);
    assert.equal(licenseLink.children[1].props.name, 'external');
    assert.equal(licenseLink.children[1].props.size, 13);
  }
});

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

test('切换确认弹框关闭时不渲染，打开时给出播放提示并可取消或确认', () => {
  globalThis.React = { useEffect() {} };
  try {
    assert.equal(ConfirmDialog({ open: false, title: 'x', message: 'y' }), null);
    const actions = [];
    const dialog = ConfirmDialog({
      open: true, title: '音乐正在播放',
      message: '歌曲《青丝》正在播放，切换到影视后将暂停播放，是否切换？',
      onConfirm: () => actions.push('confirm'), onCancel: () => actions.push('cancel'),
    });
    assert.equal(dialog.props['data-switch-confirm'], '');
    const [backdrop, section] = dialog.children;
    assert.equal(section.props.role, 'alertdialog');
    assert.equal(section.props['aria-modal'], 'true');
    const [head, actionsRow] = section.children;
    const copy = head.children[1];
    assert.equal(copy.children[0].children[0], '音乐正在播放');
    assert.match(copy.children[1].children[0], /歌曲《青丝》正在播放/);
    const [cancel, confirm] = actionsRow.children;
    assert.equal(cancel.children[0], '取消');
    assert.equal(confirm.children[0], '切换');
    backdrop.props.onClick();
    cancel.props.onClick();
    confirm.props.onClick();
    assert.deepEqual(actions, ['cancel', 'cancel', 'confirm']);
  } finally {
    delete globalThis.React;
  }
});
