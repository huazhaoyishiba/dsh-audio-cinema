import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const readSource = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const cinemaStyles = () => readdirSync(new URL('../src/styles/cinema/', import.meta.url))
  .filter((name) => name.endsWith('.css')).sort()
  .map((name) => readFileSync(new URL(`../src/styles/cinema/${name}`, import.meta.url), 'utf8')).join('\n');
const musicSource = () => ['../src/ui.mjs', ...readdirSync(new URL('../src/music-ui/', import.meta.url))
  .filter((name) => name.endsWith('.mjs')).sort().map((name) => `../src/music-ui/${name}`)]
  .map(readSource).join('\n');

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

test('共享控件模块由 esbuild 独立打包，不占用工厂参数列表', () => {
  const controls = readFileSync(new URL('../src/controls.mjs', import.meta.url), 'utf8');
  assert.match(controls, /^import \* as React from 'react';$/m);
  assert.match(controls, /^import ClipLoader from 'react-spinners\/esm\/ClipLoader\.js';$/m);
  const buildSource = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  assert.match(buildSource, /bundleBrowserModule\('src\/controls\.mjs'/);
  assert.doesNotMatch(buildSource, /moduleBody\(controls/);
  assert.doesNotMatch(buildSource, /\['React', 'ClipLoader'\]/);
  const bundle = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
  assert.match(bundle, /const Controls=\(\(__acHostReact,__acHostControls\)=>\{const module=\{exports:\{\}\};/);
  assert.doesNotMatch(bundle, /const Controls=\(\(React,ClipLoader\)/);
});

test('音乐界面与工作区浮层按 ES 模块拆分并独立打包', () => {
  const uiEntry = readSource('../src/ui.mjs');
  assert.match(uiEntry, /^import \* as React from 'react';$/m);
  assert.match(uiEntry, /from '\.\/music-ui\/shared\.mjs'/);
  assert.match(uiEntry, /from '\.\/music-ui\/views\.mjs'/);
  assert.match(uiEntry, /from '\.\/music-ui\/playbar\.mjs'/);
  assert.match(uiEntry, /from '\.\/music-ui\/settings\.mjs'/);
  const musicFiles = readdirSync(new URL('../src/music-ui/', import.meta.url)).filter((name) => name.endsWith('.mjs')).sort();
  assert.deepEqual(musicFiles, ['playbar.mjs', 'playlist.mjs', 'settings.mjs', 'shared.mjs', 'views.mjs']);
  const widgets = readSource('../src/workspace-widgets.mjs');
  assert.match(widgets, /^export function createWorkspaceWidgets/m);
  assert.match(widgets, /function FloatingReturn\(/);
  assert.match(widgets, /function FloatingLyrics\(/);
  const client = readSource('../src/client.cjs');
  assert.doesNotMatch(client, /function FloatingReturn\(/);
  assert.doesNotMatch(client, /function FloatingLyrics\(/);
  assert.match(client, /WorkspaceWidgets\.createWorkspaceWidgets/);
  const buildSource = readSource('../scripts/build.mjs');
  assert.match(buildSource, /bundleBrowserModule\('src\/ui\.mjs'\)/);
  assert.match(buildSource, /bundleBrowserModule\('src\/workspace-widgets\.mjs'\)/);
  assert.doesNotMatch(buildSource, /moduleBody\(ui/);
  const bundle = readSource('../lib/client.js');
  assert.match(bundle, /const WorkspaceWidgets=\(\(__acHostReact,__acHostControls\)=>\{/);
  assert.match(bundle, /const UI=\(\(__acHostReact,__acHostControls\)=>\{/);
});

test('旧推荐接口已下线，协议/宿主/引擎/客户端同步移除', () => {
  const protocol = readSource('../src/protocol.mjs');
  assert.doesNotMatch(protocol, /parseRecommend|method: 'recommend'|recommend:result/);
  const host = readSource('../src/host.mjs');
  assert.doesNotMatch(host, /\brecommend\s*\(/);
  const engine = readSource('../src/engine.mjs');
  assert.doesNotMatch(engine, /async recommend\s*\(/);
  assert.doesNotMatch(engine, /RECOMMEND_|fetchProviderCharts|fetchKuwoHome/);
  const client = readSource('../src/client.cjs');
  assert.doesNotMatch(client, /recommend/);
  const bundle = readSource('../lib/client.js');
  assert.doesNotMatch(bundle, /method: 'recommend'|recommend:result/);
});

test('样式按组件边界拆分，音乐与影视共享焦点、间距与颜色令牌', () => {
  const dir = new URL('../src/styles/cinema/', import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith('.css')).sort();
  assert.deepEqual(files, [
    '000-shared.css', '010-shell.css', '020-lists.css', '030-playbar.css', '040-lyrics.css',
    '050-queue.css', '060-sources.css', '070-responsive.css', '080-settings.css', '090-film-host.css',
    '092-widgets.css', '094-floating-lyrics.css', '096-select.css', '098-playlist.css',
    '100-dark-theme.css', '110-dialogs.css', '120-settings-embedded.css',
  ]);
  const shared = readSource('../src/styles/cinema/000-shared.css');
  assert.match(shared, /--ac-focus-color:/);
  assert.match(shared, /--ac-focus-color-dark:/);
  assert.match(shared, /--ac-space-md: 10px/);
  assert.match(shared, /--ac-radius-lg: 15px/);
  assert.match(shared, /:where\(\.ac-root, \.af-root\) :where\(button, \[role="button"\], input\[type="range"\]\):focus-visible/);
  const film = readSource('../src/film.css');
  assert.match(film, /--af-focus-ring: var\(--ac-focus-color-dark/);
  assert.match(film, /outline: 2px solid var\(--af-focus-ring\)/);
  assert.match(film, /gap: var\(--ac-space-sm/);
  assert.match(film, /padding: var\(--ac-space-xl/);
  const music = cinemaStyles();
  assert.match(music, /var\(--ac-focus-color-soft\)/);
  assert.match(music, /padding: var\(--ac-space-xl\) var\(--ac-pad\)/);
  assert.match(readSource('../scripts/build.mjs'), /src\/styles\/cinema/);
  assert.equal(existsSync(new URL('../src/cinema.css', import.meta.url)), false, '旧的单文件样式已迁移到 styles/cinema');
});

test('平台能力由适配模块和协议提供，界面不硬编码平台与分类编号', () => {
  const kuwo = readSource('../src/music/kuwo-charts.mjs');
  assert.match(kuwo, /export const KUWO_PLAYLIST_CAPABILITY/);
  assert.match(kuwo, /运动:366/);
  const platforms = readSource('../src/music/platforms.mjs');
  assert.match(platforms, /export function listPlatformCapabilities/);
  assert.match(platforms, /export function playlistAdapter/);
  const protocol = readSource('../src/protocol.mjs');
  assert.match(protocol, /export function parsePlatformCapabilities/);
  assert.match(protocol, /platforms: parsePlatformCapabilities/);
  const engine = readSource('../src/engine.mjs');
  assert.match(engine, /platforms: listPlatformCapabilities\(\)/);
  assert.match(engine, /playlistAdapter\(provider\)/);
  const ui = musicSource();
  assert.doesNotMatch(ui, /PLAYLIST_GROUPS/);
  assert.doesNotMatch(ui, /provider === 'kw'|provider !== 'kw'|id === 'kw'|id !== 'kw'/);
  assert.doesNotMatch(ui, /366|2200/);
  assert.match(ui, /snapshot\.platforms/);
  assert.match(ui, /playlistCapability/);
});

test('单文件构建仍内联两份样式、HLS 与音乐后台播放器', () => {
  const bundle = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
  assert.match(bundle, /const CINEMA_CSS="/);
  assert.match(bundle, /const FILM_CSS="/);
  assert.match(bundle, /const HlsLibrary=\(\(\)=>\{/);
  assert.match(bundle, /const Player=/);
  assert.match(bundle, /const FilmPlayer=\(\(\) => \{/);
  assert.match(bundle, /const FilmUI=\(\(React,Controls,FilmPlayer\) => \{/);
  assert.match(bundle, /__ModuleLoader__\.load\(\{id:'dsh-audio-cinema'/);
});

test('加载指示器统一使用 react-spinners 的 ClipLoader，不再手写转圈 CSS', () => {
  const source = readSource('../lib/client.js');
  assert.match(source, /react-spinners@0\.20\.0/);
  assert.match(source, /ClipLoader-clip/);
  const ui = musicSource();
  const film = readSource('../src/film-ui.mjs');
  const widgets = readSource('../src/workspace-widgets.mjs');
  for (const text of [ui, film, readSource('../src/client.cjs'), widgets]) {
    assert.doesNotMatch(text, /className: ['"`][^'"`]*(ac-spinner|af-spinner|acw-spinner)/);
    assert.doesNotMatch(text, /ac-empty-icon is-spinning/);
  }
  for (const text of [cinemaStyles(), readSource('../src/film.css')]) {
    assert.doesNotMatch(text, /\.(ac|af|acw)-spinner\b/);
    assert.doesNotMatch(text, /@keyframes (ac|af|acw)-spin\b/);
  }
  assert.match(ui, /Controls\.Spinner/);
  assert.match(film, /Controls\.Spinner/);
  assert.match(widgets, /import \{ Spinner \} from 'controls';/);
});

test('收藏与历史列表的行标题不展示歌曲来源标签', () => {
  const ui = musicSource();
  assert.doesNotMatch(ui, /providerLabel/);
  assert.doesNotMatch(ui, /const badge =/);
  assert.match(ui, /className: 'ac-row-title', title: track\.title \}, track\.title\), h\('div', \{ className: 'ac-row-sub'/);
});

test('音源管理与站点管理页不展示副标题、当前项行、底部提示和页脚说明', () => {
  const ui = musicSource();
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
  const ui = musicSource();
  assert.ok(ui.includes("isManager ? null : h('div', { className: 'ac-settings-foot-links' }"));
  assert.ok(ui.includes("!isManager ? h('div', { className: 'ac-settings-foot' }"));
  assert.match(ui, /音影院 \$\{versionLabel\}/);
});

test('音乐首页按分类查歌单，进入详情后才加载歌曲', () => {
  const ui = musicSource();
  assert.doesNotMatch(ui, /RecommendPanel|rpc\.recommend|打开歌单/);
  assert.match(ui, /rpc\.playlists\(\{ id: tag\.id, page: 1, provider: capability\.id \}\)/);
  assert.match(ui, /rpc\.playlists\(\{ id: tag\.id, page: nextPage, provider: capability\.id \}\)/);
  assert.doesNotMatch(ui, /ac-catalog-note|排序依据/);
  assert.doesNotMatch(ui, /加载更多后重新排序/);
  assert.match(ui, /rpc\.playlistTracks\(\{ id: item\.id, page, provider: capability\.id \}\)/);
  assert.match(ui, /detail && h\(PlaylistDetail/);
});

test('歌单分类筛选默认收起，点击外部或按 Esc 自动关闭', () => {
  const ui = musicSource();
  const css = cinemaStyles();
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
  const ui = musicSource();
  const film = readFileSync(new URL('../src/film-ui.mjs', import.meta.url), 'utf8');
  const css = cinemaStyles();
  assert.match(ui, /className: 'ac-source-manager'[\s\S]*?className: 'ac-manager-bar'[\s\S]*?className: 'ac-manager-scroll'/);
  assert.match(film, /af-sources-embedded[\s\S]*?className: 'ac-manager-bar'[\s\S]*?className: 'ac-manager-scroll'/);
  assert.match(css, /\.ac-settings-sheet\.is-manager \{[^}]*height: 100%[^}]*overflow: hidden/);
  assert.match(css, /\.ac-settings-body\.ac-manager-view \{[^}]*overflow: hidden/);
  assert.match(css, /\.ac-manager-scroll \{[^}]*overflow-y: auto/);
});

test('站点卡片不再渲染地球图标，导入导出提示统一走全局 Message 组件', () => {
  const ui = musicSource();
  const film = readFileSync(new URL('../src/film-ui.mjs', import.meta.url), 'utf8');
  const player = readFileSync(new URL('../src/player.mjs', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/client.cjs', import.meta.url), 'utf8');
  const controls = readFileSync(new URL('../src/controls.mjs', import.meta.url), 'utf8');
  const cinemaCss = cinemaStyles();
  const filmCss = readSource('../src/film.css');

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
