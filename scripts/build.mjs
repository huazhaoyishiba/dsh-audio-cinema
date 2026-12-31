import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { build as bundle } from 'esbuild';
import { checkVersion } from './version.mjs';

// 把模块源码包进 Harness 的单文件 ModuleLoader 工厂（React 由宿主 require 提供）。
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFile(resolve(root, path), 'utf8');
const version = await checkVersion();
const spinnerVersion = JSON.parse(await read('node_modules/react-spinners/package.json')).version;
const [filmCss, hlsRaw] = await Promise.all(['src/film.css', 'vendor/hls.min.js'].map(read));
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
// 单入口构建让所有页面共享 React、控件和协议。宿主只需提供 React。
const result = await bundle({
  absWorkingDir: root,
  entryPoints: ['src/client.cjs'],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'neutral',
  target: ['es2019'],
  legalComments: 'none',
  alias: { controls: './src/controls.mjs' },
  external: ['react'],
  plugins: [reactJsxRuntimePlugin],
});
const client = result.outputFiles[0].text;
const output = `// Generated from src/ by npm run build. Do not edit by hand.
// react-spinners@${spinnerVersion}
window.__ModuleLoader__.load({id:'dsh-audio-cinema',factory(require){
const hostReact = require('react');
const PluginVersion=${JSON.stringify(version)};
const CINEMA_CSS=${JSON.stringify(css)};
const FILM_CSS=${JSON.stringify(filmCss)};
const HlsLibrary=(()=>{const module={exports:{}};const exports=module.exports;${hls}
return module.exports;})();
const module = { exports: {} };
((module, exports, require) => {
${client}
})(module, module.exports, id => {
  if (id === 'react') return hostReact;
  throw new Error('Unexpected bundled module: ' + id);
});
return module.exports;
}});
`;
new Script(output, { filename: 'client.js' });
await mkdir(resolve(root, 'lib'), { recursive: true });
await writeFile(resolve(root, 'lib/client.js'), output);
console.log(`Built lib/client.js v${version} (${Math.round(Buffer.byteLength(output) / 1024)} KiB, cinema css ${Math.round(Buffer.byteLength(css) / 1024)} KiB, film css ${Math.round(Buffer.byteLength(filmCss) / 1024)} KiB, hls ${Math.round(Buffer.byteLength(hls) / 1024)} KiB, client ${Math.round(Buffer.byteLength(client) / 1024)} KiB)`);
