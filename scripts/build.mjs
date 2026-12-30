import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { build as bundle } from 'esbuild';
import { checkVersion } from './version.mjs';

// 把纯模块源码包进 Harness 的单文件 ModuleLoader 工厂（React 由宿主 require 提供）。
// 音乐（落雪风格）与影视（zyfun 风格）共用同一个 ModuleLoader 工厂：Protocol/Player/UI + FilmUI + 两份 CSS + hls.js。
// 业务源码保持 import-free；只有第三方加载组件 react-spinners 的 ClipLoader 由 esbuild 打成片段内联。
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFile(resolve(root, path), 'utf8');
const version = await checkVersion();
const spinnerVersion = JSON.parse(await read('node_modules/react-spinners/package.json')).version;
const spinnerEntry = resolve(root, 'node_modules/react-spinners/esm/ClipLoader.js');
const [protocol, player, controls, ui, filmUi, css, filmCss, hlsRaw, client] = await Promise.all(
  ['src/protocol.mjs', 'src/player.mjs', 'src/controls.mjs', 'src/ui.mjs', 'src/film-ui.mjs', 'src/cinema.css', 'src/film.css', 'vendor/hls.min.js', 'src/client.cjs'].map(read),
);
const hls = hlsRaw.replace(/\/\/# sourceMappingURL=.*$/m, '').trim();
// react-spinners 是标准 React 组件库，但宿主只向插件提供 React 本体；这里把 ClipLoader
// 打成自包含片段，并用下面对宿主 React 的转接层替换它对 react/jsx-runtime 的引用。
const spinnerBundle = (await bundle({
  entryPoints: [spinnerEntry],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'neutral',
  target: ['es2019'],
  minify: true,
  legalComments: 'none',
  external: ['react'],
  plugins: [{
    name: 'ac-react-jsx-runtime',
    setup(build) {
      build.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({ path: 'react-jsx-runtime', namespace: 'ac-react-jsx-runtime' }));
      build.onLoad({ filter: /.*/, namespace: 'ac-react-jsx-runtime' }, () => ({
        contents: "const React = require('react');\nfunction jsx(type, props, key) { return React.createElement(type, props, key); }\nmodule.exports = { jsx, jsxs: jsx, Fragment: React.Fragment };",
        loader: 'js',
      }));
    },
  }],
})).outputFiles[0].text.trim();
const clipLoader = `(()=>{const module={exports:{}};const exports=module.exports;const require=(id)=>{if(id==='react')return React;throw new Error('Unexpected bundled module: '+id);};${spinnerBundle}\nreturn module.exports.default||module.exports;})()`;
function moduleBody(source, names, params = []) {
  if (/^\s*import\s/m.test(source)) throw new Error('Browser source must remain import-free; use the existing host platform boundary');
  const binding = params.length ? `(${params.join(',')}) =>` : `() =>`;
  const args = params.join(',');
  return `(${binding} {\n${source.replace(/^export /gm, '')}\nreturn {${names.join(',')}};\n})(${args})`;
}
const output = `// Generated from src/ by npm run build. Do not edit by hand.\nwindow.__ModuleLoader__.load({id:'dsh-audio-cinema',factory(require){\nconst module={exports:{}};\nconst PluginVersion=${JSON.stringify(version)};\nconst SpinnerLibrary=${JSON.stringify(`react-spinners@${spinnerVersion}`)};\nconst React=require('react');\nconst Protocol=${moduleBody(protocol, ['PACKAGE_ID', 'INVOCATIONS'])};\nconst Player=${moduleBody(player, ['createPlayer', 'parseLrc'])};\nconst HlsLibrary=(()=>{const module={exports:{}};const exports=module.exports;${hls}\nreturn module.exports;})();\nconst ClipLoader=${clipLoader};\nconst Controls=${moduleBody(controls, ['Toolbar', 'SourceImport', 'Select', 'ConfirmDialog', 'OpenSourceCredits', 'Spinner', 'MessageStack', 'message', 'downloadJsonFile', 'exportFilename', 'sourceFileError'], ['React', 'ClipLoader'])};\nconst FilmUI=${moduleBody(filmUi, ['FilmApp'], ['React', 'Controls'])};\nconst UI=${moduleBody(ui, ['CinemaApp'], ['React', 'Controls'])};\nconst CINEMA_CSS=${JSON.stringify(css)};\nconst FILM_CSS=${JSON.stringify(filmCss)};\n${client}\nreturn module.exports;\n}});\n`;
new Script(output, { filename: 'client.js' });
await mkdir(resolve(root, 'lib'), { recursive: true });
await writeFile(resolve(root, 'lib/client.js'), output);
console.log(`Built lib/client.js v${version} (${Math.round(Buffer.byteLength(output) / 1024)} KiB, film css ${Math.round(Buffer.byteLength(filmCss) / 1024)} KiB, hls ${Math.round(Buffer.byteLength(hls) / 1024)} KiB, react-spinners ClipLoader ${Math.round(Buffer.byteLength(spinnerBundle) / 1024)} KiB)`);
