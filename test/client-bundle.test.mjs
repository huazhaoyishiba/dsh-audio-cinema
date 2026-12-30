import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// 在浏览器里，宿主先提供 React，再执行工厂；这里用同样的顺序验证构建产物。
// 回归：UI 模块曾在 client.cjs 的 const React 初始化前引用 React，导致真实宿主
// 报 "Cannot access 'React' before initialization"；server-only 冒烟发现不了。
test('客户端工厂可由宿主初始化，React 只由宿主提供一次', () => {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
  let descriptor;
  const sandbox = {
    window: { __ModuleLoader__: { load(value) { descriptor = value; } } },
  };
  vm.runInNewContext(source, sandbox, { filename: 'client.js' });
  assert.equal(descriptor?.id, 'dsh-audio-cinema');
  let reactRequires = 0;
  const fakeReact = {
    createElement() { return {}; },
    createContext() { return { Provider: 'Provider' }; },
    useContext() { return undefined; },
    Fragment: 'Fragment',
    useState() { return [null, () => {}]; },
    useEffect() {},
    memo(component) { return component; },
  };
  const exports = descriptor.factory((name) => {
    assert.equal(name, 'react');
    reactRequires += 1;
    return fakeReact;
  });
  assert.equal(reactRequires, 1);
  assert.deepEqual([...exports.inject], ['slots', 'layout', 'remote']);
  assert.equal(typeof exports.apply, 'function');
});

test('加载指示器统一使用 react-spinners 的 ClipLoader，不再手写转圈 CSS', () => {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
  assert.match(source, /react-spinners@0\.20\.0/);
  assert.match(source, /ClipLoader-clip/);
  for (const file of ['ui.mjs', 'film-ui.mjs', 'client.cjs']) {
    const text = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /className: ['"`][^'"`]*(ac-spinner|af-spinner|acw-spinner)/);
    assert.doesNotMatch(text, /ac-empty-icon is-spinning/);
  }
  for (const file of ['cinema.css', 'film.css']) {
    const text = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /\.(ac|af|acw)-spinner\b/);
    assert.doesNotMatch(text, /@keyframes (ac|af|acw)-spin\b/);
  }
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  const film = readFileSync(new URL('../src/film-ui.mjs', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/client.cjs', import.meta.url), 'utf8');
  assert.match(ui, /Controls\.Spinner/);
  assert.match(film, /Controls\.Spinner/);
  assert.match(client, /const \{ Spinner \} = Controls;/);
});

test('收藏与历史列表的行标题不展示歌曲来源标签', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /providerLabel/);
  assert.doesNotMatch(ui, /const badge =/);
  assert.match(ui, /className: 'ac-row-title', title: track\.title \}, track\.title\), h\('div', \{ className: 'ac-row-sub'/);
});

test('音源管理与站点管理页不展示副标题、当前项行、底部提示和页脚说明', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  const film = readFileSync(new URL('../src/film-ui.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /当前音源：/);
  assert.doesNotMatch(ui, /切换与移除即时生效/);
  assert.doesNotMatch(ui, /导入、切换或移除音乐音源/);
  assert.doesNotMatch(ui, /导入、切换、启停或移除影视站点/);
  assert.doesNotMatch(ui, /更改即时生效，配置保存在本机/);
  assert.doesNotMatch(ui, /ac-manager-tip/);
  assert.doesNotMatch(film, /当前站点：\$\{currentSite/);
  assert.doesNotMatch(film, /停用的站点会保留配置，不参与聚合搜索/);
  assert.doesNotMatch(film, /af-sources-tip/);
  assert.match(ui, /isManager \? '' : '更改即时生效，偏好保存在本机。'/);
});

test('音源与站点管理卡片不再显示底部版本号，设置主面板仍保留', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  assert.ok(ui.includes("isManager ? null : h('div', { className: 'ac-settings-foot-links' }"));
  assert.ok(ui.includes("!isManager ? h('div', { className: 'ac-settings-foot' }"));
  assert.match(ui, /音影院 \$\{versionLabel\}/);
});

test('音乐首页按分类查歌单，进入详情后才加载歌曲', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /RecommendPanel|rpc\.recommend|打开歌单/);
  assert.match(ui, /rpc\.playlists\(\{ id: tag.id \}\)/);
  assert.match(ui, /rpc\.playlistTracks\(\{ id: item.id, page \}\)/);
  assert.match(ui, /detail && h\(PlaylistDetail/);
});

test('歌单分类筛选默认收起，点击外部或按 Esc 自动关闭', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/cinema.css', import.meta.url), 'utf8');
  const menu = ui.slice(ui.indexOf('function PlaylistMenu('), ui.indexOf('function PlaylistStatus('));
  assert.match(menu, /const \[open, setOpen\] = React\.useState\(false\);/);
  assert.doesNotMatch(menu, /name: '默认'/);
  assert.match(menu, /!root\.current\?\.contains\(event\.target\)[^\n]*setOpen\(false\)/);
  assert.match(menu, /document\.addEventListener\('pointerdown', outside, true\)/);
  assert.match(menu, /document\.removeEventListener\('pointerdown', outside, true\)/);
  assert.match(menu, /document\.addEventListener\('click', outside, true\)/);
  assert.match(menu, /document\.removeEventListener\('click', outside, true\)/);
  assert.match(menu, /document\.addEventListener\('keydown', escape\)/);
  assert.match(menu, /event\.key !== 'Escape'/);
  assert.match(css, /\.ac-genre-popup \{[^}]*padding: 10px 17px 15px;/);
  assert.match(css, /\.ac-genre-popup section:first-child \{ margin-top: 0; \}/);
});

test('音源与站点管理页固定标题和操作栏，仅列表区域滚动', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  const film = readFileSync(new URL('../src/film-ui.mjs', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/cinema.css', import.meta.url), 'utf8');
  assert.match(ui, /className: 'ac-source-manager'[\s\S]*?className: 'ac-manager-bar'[\s\S]*?className: 'ac-manager-scroll'/);
  assert.match(film, /af-sources-embedded[\s\S]*?className: 'ac-manager-bar'[\s\S]*?className: 'ac-manager-scroll'/);
  assert.match(css, /\.ac-settings-sheet\.is-manager \{[^}]*height: 100%[^}]*overflow: hidden/);
  assert.match(css, /\.ac-settings-body\.ac-manager-view \{[^}]*overflow: hidden/);
  assert.match(css, /\.ac-manager-scroll \{[^}]*overflow-y: auto/);
});

test('站点卡片不再渲染地球图标，导入导出提示统一走全局 Message 组件', () => {
  const ui = readFileSync(new URL('../src/ui.mjs', import.meta.url), 'utf8');
  const film = readFileSync(new URL('../src/film-ui.mjs', import.meta.url), 'utf8');
  const player = readFileSync(new URL('../src/player.mjs', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/client.cjs', import.meta.url), 'utf8');
  const controls = readFileSync(new URL('../src/controls.mjs', import.meta.url), 'utf8');
  const cinemaCss = readFileSync(new URL('../src/cinema.css', import.meta.url), 'utf8');
  const filmCss = readFileSync(new URL('../src/film.css', import.meta.url), 'utf8');

  assert.doesNotMatch(film, /af-site-icon/);
  assert.doesNotMatch(cinemaCss, /af-site-icon/);
  assert.doesNotMatch(filmCss, /af-site-icon|af-toasts|af-toast-in/);
  assert.doesNotMatch(ui, /ac-toasts|ac-manager-notice|data-source-export-notice/);
  assert.doesNotMatch(controls, /ac-import-error/);
  assert.doesNotMatch(cinemaCss, /ac-toast\b|ac-import-error|ac-manager-notice/);

  assert.match(controls, /export const message = \{/);
  assert.match(controls, /export function MessageStack\(\)/);
  assert.match(controls, /MESSAGE_DURATIONS = \{ ok: 3000, info: 3000, warn: 3800, error: 5000 \}/);
  assert.ok(controls.includes('message.show('));
  assert.match(ui, /Controls\.message\.show\(/);
  assert.ok(ui.includes('h(Controls.MessageStack)'));
  assert.ok(!ui.includes('ac-toasts'));
  assert.match(film, /Controls\.message\.show\(/);
  assert.doesNotMatch(film, /af-toasts/);
  assert.match(player, /export function createPlayer\(\{ rpc, audio, storage = null, onToast = null \}\)/);
  assert.match(player, /toast\(errorText\(error\), 'error'\)/);
  assert.match(client, /createPlayer\(\{[\s\S]*?onToast: \(\{ text, kind, group \}\) => Controls\.message\.show\(text, kind, \{ group \}\)[\s\S]*?\}\)/);
  assert.match(cinemaCss, /\.ac-message-layer \{[^}]*top: 18px;[^}]*z-index: 140/);
  assert.match(cinemaCss, /\.ac-message\.is-error\b/);
  assert.match(cinemaCss, /body\[data-ds-dark-theme\] \.ac-message/);
});
