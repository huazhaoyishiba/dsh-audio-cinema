// Node 测试用：把 src/controls.mjs 按真实 ESM 入口打包，React 与 ClipLoader 换成轻量 stub，
// 让测试可以像真实构建一样加载控件模块，而不在 Node 里解析 react-spinners 的浏览器子路径。
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

export async function loadControlsModule() {
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL('../../src/controls.mjs', import.meta.url))],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'neutral',
    target: ['es2020'],
    plugins: [{
      name: 'controls-test-stubs',
      setup(build) {
        build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'controls-test' }));
        build.onResolve({ filter: /^react-spinners/ }, () => ({ path: 'spinner', namespace: 'controls-test' }));
        build.onLoad({ filter: /.*/, namespace: 'controls-test' }, (args) => ({
          contents: args.path === 'react'
            ? 'module.exports = globalThis.React;'
            : "module.exports = { __esModule: true, default: function ClipLoader(props) { return { type: 'ClipLoader', props }; } };",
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
