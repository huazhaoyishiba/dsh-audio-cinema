import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { build as bundle } from 'esbuild';
import { checkVersion } from './version.mjs';

// 把模块源码包进 Harness 的单文件 ModuleLoader 工厂（React 由宿主 require 提供）。
// 已迁移的控件、音乐播放器、音乐界面与工作区浮层使用标准 import，由 esbuild 独立打包；其余源码暂保持 import-free，
// 由 moduleBody 内联，后续按优化清单逐模块迁移。宿主始终只调用一次 require('react')。
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFile(resolve(root, path), 'utf8');
const version = await checkVersion();
const spinnerVersion = JSON.parse(await read('node_modules/react-spinners/package.json')).version;
const [protocol, filmPlayer, filmUi, filmCss, hlsRaw, client] = await Promise.all(
  ['src/protocol.mjs', 'src/film-player.mjs', 'src/film-ui.mjs', 'src/film.css', 'vendor/hls.min.js', 'src/client.cjs'].map(read),
);
const cinemaCssDir = 'src/styles/cinema';
const cinemaCssFiles = (await readdir(resolve(root, cinemaCssDir))).filter((name) => name.endsWith('.css')).sort();
const css = (await Promise.all(cinemaCssFiles.map((name) => read(`${cinemaCssDir}/${name}`)))).join('\n');
const hls = hlsRaw.replace(/\/\/# sourceMappingURL=.*$/m, '').trim();
// react-spinners 的 ClipLoader 通过 jsx-runtime 引入 React；宿主只提供 React 本体，
// 这里把 jsx-runtime 转接为 React.createElement，避免打包产物再向宿主请求额外模块。
const reactJsxRuntimePlugin = {
  name: 'ac-react-jsx-runtime',
  setup(build) {
    build.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({ path: 'react-jsx-runtime', namespace: 'ac-react-jsx-runtime' }));
    build.onLoad({ filter: /.*/, namespace: 'ac-react-jsx-runtime' }, () => ({
      // jsx/jsxs 的 children 位于 props 中；不能把 key（可能为 undefined）作为第三个参数传给
      // React.createElement，否则会把 props.children 覆盖成 undefined（ClipLoader 的 keyframes 会丢失）。
      contents: "const React = require('react');\nfunction jsx(type, props, key) {\n  const config = { ...(props || {}) };\n  const children = config.children;\n  delete config.children;\n  if (key !== undefined) config.key = key;\n  return React.createElement(type, config, children);\n}\nmodule.exports = { jsx, jsxs: jsx, Fragment: React.Fragment };",
      loader: 'js',
    }));
  },
};
async function bundleBrowserModule(entry, { minify = false } = {}) {
  return (await bundle({
    entryPoints: [resolve(root, entry)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'neutral',
    target: ['es2019'],
    minify,
    legalComments: 'none',
    external: ['react', 'controls'],
    plugins: [reactJsxRuntimePlugin],
  })).outputFiles[0].text.trim();
}
const playerBundle = await bundleBrowserModule('src/player.mjs');
const controlsBundle = await bundleBrowserModule('src/controls.mjs', { minify: true });
const uiBundle = await bundleBrowserModule('src/ui.mjs');
const workspaceBundle = await bundleBrowserModule('src/workspace-widgets.mjs');
function moduleBody(source, names, params = []) {
  if (/^\s*import\s/m.test(source)) throw new Error('Browser source must remain import-free; use the existing host platform boundary');
  const binding = params.length ? `(${params.join(',')}) =>` : `() =>`;
  const args = params.join(',');
  return `(${binding} {\n${source.replace(/^export /gm, '')}\nreturn {${names.join(',')}};\n})(${args})`;
}
function bundleWrapper(code, { controls = false } = {}) {
  // 使用独立的宿主参数名，避免与打包片段内部的 `var React` / `var Controls` 声明冲突（变量提升会遮蔽外层同名变量）。
  const controlsBranch = controls ? "if(id==='controls')return __acHostControls;" : '';
  return `((__acHostReact,__acHostControls)=>{const module={exports:{}};const exports=module.exports;const require=(id)=>{if(id==='react')return __acHostReact;${controlsBranch}throw new Error('Unexpected bundled module: '+id);};${code}\nreturn module.exports;})(React,${controls ? 'Controls' : 'undefined'})`;
}
const controlsModule = bundleWrapper(controlsBundle);
const output = `// Generated from src/ by npm run build. Do not edit by hand.\nwindow.__ModuleLoader__.load({id:'dsh-audio-cinema',factory(require){\nconst module={exports:{}};\nconst PluginVersion=${JSON.stringify(version)};\nconst SpinnerLibrary=${JSON.stringify(`react-spinners@${spinnerVersion}`)};\nconst React=require('react');\nconst Protocol=${moduleBody(protocol, ['PACKAGE_ID', 'INVOCATIONS'])};\nconst Player=${bundleWrapper(playerBundle)};\nconst FilmPlayer=${moduleBody(filmPlayer, ['createFilmPlayer'])};\nconst HlsLibrary=(()=>{const module={exports:{}};const exports=module.exports;${hls}\nreturn module.exports;})();\nconst Controls=${controlsModule};\nconst WorkspaceWidgets=${bundleWrapper(workspaceBundle, { controls: true })};\nconst FilmUI=${moduleBody(filmUi, ['FilmApp'], ['React', 'Controls', 'FilmPlayer'])};\nconst UI=${bundleWrapper(uiBundle, { controls: true })};\nconst CINEMA_CSS=${JSON.stringify(css)};\nconst FILM_CSS=${JSON.stringify(filmCss)};\n${client}\nreturn module.exports;\n}});\n`;
new Script(output, { filename: 'client.js' });
await mkdir(resolve(root, 'lib'), { recursive: true });
await writeFile(resolve(root, 'lib/client.js'), output);
console.log(`Built lib/client.js v${version} (${Math.round(Buffer.byteLength(output) / 1024)} KiB, cinema css ${Math.round(Buffer.byteLength(css) / 1024)} KiB, film css ${Math.round(Buffer.byteLength(filmCss) / 1024)} KiB, hls ${Math.round(Buffer.byteLength(hls) / 1024)} KiB, controls ${Math.round(Buffer.byteLength(controlsBundle) / 1024)} KiB, ui ${Math.round(Buffer.byteLength(uiBundle) / 1024)} KiB, widgets ${Math.round(Buffer.byteLength(workspaceBundle) / 1024)} KiB)`);
