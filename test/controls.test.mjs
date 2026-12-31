import test from 'node:test';
import assert from 'node:assert/strict';
import { loadControlsModule } from './helpers/load-controls.mjs';

// controls.mjs 已迁移为标准 ES 模块，真实构建由 esbuild 打包；
// 测试中用同一打包器把 react 与 ClipLoader 换成轻量 stub，只记录元素和事件，不挂载 DOM。
globalThis.React = {
  createElement(type, props, ...children) { return { type, props, children: children.flat() }; },
  useRef(value) { return { current: value }; },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
  useEffect() {},
};
const controls = await loadControlsModule();
const { Toolbar, sourceFileError, ConfirmDialog, OpenSourceCredits, OPEN_SOURCE_CREDITS, message, MessageStack } = controls;

for (const film of [false, true]) {
  const module = film ? '影视' : '音乐';
  test(module + '顶部菜单可切换模块、进入收藏历史/设置并提交查询', () => {
    const actions = [];
    const [modes, form, nav] = Toolbar({
      film, onRefresh: () => actions.push('refresh'), view: 'favorites', sourceName: '示例', scopes: [],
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
    nav.children.find(item => item.props.title === '刷新当前列表').props.onClick();
    nav.children.find(item => item.props['data-settings-trigger']).props.onClick();
    form.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(actions, ['search', 'switch', 'search', 'history', 'refresh', 'settings', 'submit']);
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
  assert.equal(ConfirmDialog({ open: false, title: 'x', message: 'y' }), null);
  const actions = [];
  const dialog = ConfirmDialog({
    open: true, title: '切换到影视？', message: '当前歌曲将暂停，回来后可以继续听。',
    media: { name: '青丝', subtitle: '歌手', artwork: '封面' },
    cancelText: '继续听歌', confirmText: '暂停并切换',
    onConfirm: () => actions.push('confirm'), onCancel: () => actions.push('cancel'),
  });
  assert.equal(dialog.props['data-switch-confirm'], '');
  const [backdrop, section] = dialog.children;
  assert.equal(section.props.role, 'alertdialog');
  assert.equal(section.props['aria-modal'], 'true');
  const [title, message, media, actionsRow] = section.children;
  assert.equal(section.props['aria-describedby'], [message.props.id, media.props.id].join(' '));
  assert.equal(title.children[0], '切换到影视？');
  assert.match(message.children[0], /当前歌曲将暂停/);
  assert.equal(media.children[0].children[0], '封面');
  assert.equal(media.children[1].children[0].children[0], '青丝');
  assert.equal(media.children[1].children[1].children[0], '歌手');
  const [cancel, confirm] = actionsRow.children;
  assert.equal(cancel.children[0], '继续听歌');
  assert.equal(confirm.children[0], '暂停并切换');
  backdrop.props.onClick();
  cancel.props.onClick();
  confirm.props.onClick();
  assert.deepEqual(actions, ['cancel', 'cancel', 'confirm']);
});

test('全局轻提示只显示最新一条，重复提示重置计时', async () => {
  message.clear();
  const seen = [];
  const off = message.subscribe((items) => seen.push(items.map((item) => item.id)));
  try {
    const first = message.show('已导出 1 个音源，可通过「导入音源」恢复。', 'ok', { group: 'music-export', duration: 80 });
    assert.ok(first);
    assert.equal(message.items.length, 1);
    const second = message.show('导出失败：磁盘已满', 'error', { group: 'music-export', duration: 25 });
    assert.equal(message.items.length, 1);
    assert.equal(message.items[0].id, second, '同组提示应替换旧提示，不叠加显示');
    assert.equal(message.items[0].kind, 'error');
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(message.items.length, 0, '错误提示应按设定时长自动消失');

    const refresh = message.show('已刷新', 'ok', { duration: 15 });
    const count = seen.length;
    assert.equal(message.show('已刷新', 'ok', { duration: 5000 }), refresh);
    await new Promise(resolve => setTimeout(resolve, 35));
    assert.equal(seen.length, count);
    assert.equal(message.items[0].id, refresh);
    message.show('第二条', 'warn', { group: 'film' });
    message.show('第三条', 'info', { group: 'music' });
    message.dismiss(refresh);
    message.clear('film');
    assert.deepEqual(message.items.map(item => item.text), ['第三条']);
    assert.ok(seen.every(ids => ids.length <= 1));
    message.clear();
    assert.equal(message.items.length, 0);
  } finally {
    message.clear();
    off();
  }
});

test('全局 MessageStack 在应用根部渲染轻提示，并区分成功、警告与错误角色', () => {
  try {
    message.clear();
    assert.equal(MessageStack(), null);
    for (const [kind, role, mark] of [['ok', 'status', '✓'], ['warn', 'status', '!'], ['error', 'alert', '✕']]) {
      message.show('测试提示', kind);
      const tree = MessageStack();
      assert.equal(tree.props.className, 'ac-message-layer');
      assert.equal(tree.props['data-message-layer'], '');
      assert.equal(tree.children.length, 1);
      assert.equal(tree.children[0].props.className, 'ac-message is-' + kind);
      assert.equal(tree.children[0].props.role, role);
      assert.equal(tree.children[0].children[0].children[0], mark);
    }
  } finally {
    message.clear();
  }
});
