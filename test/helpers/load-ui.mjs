// Node 测试用：按真实 ESM 入口打包音乐 UI，并把 react / controls 指向测试注入的全局 stub。
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

export async function loadUiModule() {
  const bundled = await build({
    stdin: {
      contents: "export { CinemaApp } from './ui.mjs'; export * as FilmUI from './film-ui.mjs'; export { FilmStage } from './film-ui/stage.mjs';",
      resolveDir: fileURLToPath(new URL('../../src/', import.meta.url)),
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'neutral',
    target: ['es2020'],
    plugins: [{
      name: 'ui-test-stubs',
      setup(build) {
        build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'ui-test' }));
        build.onResolve({ filter: /^controls$/ }, () => ({ path: 'controls', namespace: 'ui-test' }));
        build.onLoad({ filter: /.*/, namespace: 'ui-test' }, (args) => ({
          contents: args.path === 'react' ? 'module.exports = globalThis.React;' : 'module.exports = globalThis.Controls;',
          loader: 'js',
        }));
      },
    }],
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', bundled.outputFiles[0].text)(
    module,
    module.exports,
    (id) => { throw new Error(`unexpected host module: ${id}`); },
  );
  return module.exports;
}
