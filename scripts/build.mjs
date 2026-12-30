import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { checkVersion } from './version.mjs';

// 把纯模块源码包进 Harness 的单文件 ModuleLoader 工厂，不引入打包器（React 由宿主 require 提供）。
// 音乐（落雪风格）与影视（zyfun 风格）共用同一个 ModuleLoader 工厂：Protocol/Player/UI + FilmUI + 两份 CSS + hls.js。
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFile(resolve(root, path), 'utf8');
const version = await checkVersion();
const [protocol, player, controls, ui, filmUi, css, filmCss, hlsRaw, client] = await Promise.all(
  ['src/protocol.mjs', 'src/player.mjs', 'src/controls.mjs', 'src/ui.mjs', 'src/film-ui.mjs', 'src/cinema.css', 'src/film.css', 'vendor/hls.min.js', 'src/client.cjs'].map(read),
);
const hls = hlsRaw.replace(/\/\/# sourceMappingURL=.*$/m, '').trim();
function moduleBody(source, names, params = []) {
  if (/^\s*import\s/m.test(source)) throw new Error('Browser source must remain import-free; use the existing host platform boundary');
  const binding = params.length ? `(${params.join(',')}) =>` : `() =>`;
  const args = params.join(',');
  return `(${binding} {\n${source.replace(/^export /gm, '')}\nreturn {${names.join(',')}};\n})(${args})`;
}
const output = `// Generated from src/ by npm run build. Do not edit by hand.\nwindow.__ModuleLoader__.load({id:'dsh-audio-cinema',factory(require){\nconst module={exports:{}};\nconst PluginVersion=${JSON.stringify(version)};\nconst React=require('react');\nconst Protocol=${moduleBody(protocol, ['PACKAGE_ID', 'INVOCATIONS'])};\nconst Player=${moduleBody(player, ['createPlayer', 'parseLrc'])};\nconst HlsLibrary=(()=>{const module={exports:{}};const exports=module.exports;${hls}\nreturn module.exports;})();\nconst Controls=${moduleBody(controls, ['Toolbar', 'SourceImport', 'Select', 'ConfirmDialog', 'OpenSourceCredits', 'downloadJsonFile', 'exportFilename', 'sourceFileError'], ['React'])};\nconst FilmUI=${moduleBody(filmUi, ['FilmApp'], ['React', 'Controls'])};\nconst UI=${moduleBody(ui, ['CinemaApp'], ['React', 'Controls'])};\nconst CINEMA_CSS=${JSON.stringify(css)};\nconst FILM_CSS=${JSON.stringify(filmCss)};\n${client}\nreturn module.exports;\n}});\n`;
new Script(output, { filename: 'client.js' });
await mkdir(resolve(root, 'lib'), { recursive: true });
await writeFile(resolve(root, 'lib/client.js'), output);
console.log(`Built lib/client.js v${version} (${Math.round(Buffer.byteLength(output) / 1024)} KiB, film css ${Math.round(Buffer.byteLength(filmCss) / 1024)} KiB, hls ${Math.round(Buffer.byteLength(hls) / 1024)} KiB)`);
