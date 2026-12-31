// 真实浏览器回归测试的 Node 侧工具：加载 React、构建产物与页面内 mock host。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CLIENT = resolve(ROOT, 'lib/client.js');
const HARNESS = resolve(ROOT, 'test/helpers/ui-harness-browser.js');

// 把 React/ReactDOMClient 打成一个浏览器脚本，模拟宿主向插件提供同一份 React。
export async function buildReactBundle() {
  const result = await build({
    stdin: {
      contents: "import * as React from 'react'; import * as ReactDOMClient from 'react-dom/client'; window.React = React; window.ReactDOMClient = ReactDOMClient;",
      resolveDir: ROOT,
      loader: 'js',
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return result.outputFiles[0].text;
}

export async function launchBrowser() {
  try {
    return { browser: await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] }) };
  } catch (error) {
    return { browser: null, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** 在组件函数体开头插入计数，统计真实 React 渲染调用次数；不改变组件行为。 */
export function instrumentClient(source) {
  const names = [
    'CinemaApp', 'MusicShell', 'PlaylistHome', 'PlaylistCatalog', 'PlaylistDetail', 'TrackRow',
    'PlayBar', 'LyricsOverlay', 'FloatingReturn', 'FloatingLyrics', 'QueuePanel',
  ];
  for (const name of names) {
    const token = `function ${name}(`;
    let from = 0;
    for (;;) {
      const at = source.indexOf(token, from);
      if (at < 0) break;
      let i = at + token.length - 1;
      let depth = 0;
      for (; i < source.length; i += 1) {
        if (source[i] === '(') depth += 1;
        else if (source[i] === ')') { depth -= 1; if (depth === 0) { i += 1; break; } }
      }
      while (i < source.length && source[i] !== '{') i += 1;
      const bump = ` window.__perf.bump(${JSON.stringify(name)});`;
      source = source.slice(0, i + 1) + bump + source.slice(i + 1);
      from = i + 1 + bump.length;
    }
    if (!source.includes(`window.__perf.bump(${JSON.stringify(name)})`)) {
      throw new Error(`无法插桩组件 ${name}，构建产物结构可能已变化`);
    }
  }
  return source;
}

const PERF_INIT = () => {
  window.__perf = {
    counts: {},
    bump(name) { this.counts[name] = (this.counts[name] || 0) + 1; },
    snapshot() { return { ...this.counts }; },
  };
  const listeners = new WeakMap();
  let nextId = 0;
  const add = HTMLMediaElement.prototype.addEventListener;
  const remove = HTMLMediaElement.prototype.removeEventListener;
  const keyOf = (type, fn) => {
    if (!fn || (typeof fn !== 'object' && typeof fn !== 'function')) return null;
    if (!fn.__acListenerId) fn.__acListenerId = `l${++nextId}`;
    return `${type}:${fn.__acListenerId}`;
  };
  HTMLMediaElement.prototype.addEventListener = function addEventListener(type, fn, options) {
    const key = keyOf(type, fn);
    if (key) {
      let set = listeners.get(this);
      if (!set) listeners.set(this, (set = new Set()));
      set.add(key);
    }
    return add.call(this, type, fn, options);
  };
  HTMLMediaElement.prototype.removeEventListener = function removeEventListener(type, fn, options) {
    const key = keyOf(type, fn);
    if (key) listeners.get(this)?.delete(key);
    return remove.call(this, type, fn, options);
  };
  window.__mediaListenerCount = (el) => listeners.get(el)?.size ?? 0;

  // 可控播放时钟：替换 audio.currentTime 的读取值，再手动派发 timeupdate，
  // 这样不依赖真实等待 30 秒，也不会因为反复 seek 触发非进度事件。
  window.__installFakePlaybackClock = (startAt) => {
    const audio = document.querySelector('audio');
    if (!window.__fakePlayback) {
      const clock = { audio, state: { value: startAt ?? audio.currentTime } };
      Object.defineProperty(audio, 'currentTime', {
        configurable: true,
        get() { return clock.state.value; },
        set(value) { clock.state.value = Number(value) || 0; },
      });
      window.__fakePlayback = clock;
    } else {
      window.__fakePlayback.audio = audio;
      if (startAt !== undefined) window.__fakePlayback.state.value = startAt;
    }
    return window.__fakePlayback.state.value;
  };
  window.__advancePlayback = async (updates, step = 0.25) => {
    const clock = window.__fakePlayback;
    if (!clock) throw new Error('fake playback clock not installed');
    const limit = Math.max(0, (clock.audio.duration || 0) - 0.25);
    const before = window.__perf.snapshot();
    const started = performance.now();
    for (let i = 0; i < updates; i += 1) {
      clock.state.value = Math.min(limit, clock.state.value + step);
      clock.audio.dispatchEvent(new Event('timeupdate'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const elapsedMs = performance.now() - started;
    const after = window.__perf.snapshot();
    const delta = {};
    for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) delta[name] = (after[name] || 0) - (before[name] || 0);
    return { elapsedMs, before, after, delta, position: clock.state.value };
  };
};

export async function openUiPage(browser, reactBundle, { viewport = { width: 1280, height: 800 }, harnessOptions = {} } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  if (harnessOptions.storageOrigin) {
    await page.route('https://cinema.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto('https://cinema.test/');
  }
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}</style></head><body></body></html>');
  await page.evaluate(PERF_INIT);
  await page.addScriptTag({ content: reactBundle });
  await page.addScriptTag({ content: readFileSync(HARNESS, 'utf8') });
  await page.evaluate(() => { window.__ModuleLoader__ = { load(value) { window.__descriptor = value; } }; });
  await page.addScriptTag({ content: instrumentClient(readFileSync(CLIENT, 'utf8')), filename: 'client.js' });
  await page.evaluate((options) => window.__installCinemaHarness(options), harnessOptions);
  return { context, page, errors };
}

export async function playFirstTrack(page, { openLyrics = false } = {}) {
  await page.waitForSelector('.ac-playlist-row, .ac-playlist-card');
  await page.locator('.ac-playlist-row, .ac-playlist-card').first().click();
  await page.waitForSelector('.ac-playlist-detail .ac-row');
  await page.locator('.ac-playlist-detail .ac-row').first().click();
  await page.waitForFunction(() => {
    const audio = document.querySelector('audio');
    return !!audio && !audio.paused && audio.duration > 1 && audio.readyState >= 2;
  });
  await page.waitForSelector('.ac-playlist-detail .ac-row.is-current');
  await page.waitForFunction(() => {
    const input = document.querySelector('.ac-progress');
    return !!input && !input.disabled;
  });
  if (openLyrics) {
    await page.locator('.ac-bar-cover').click();
    await page.waitForSelector('.ac-lyrics-overlay');
  }
}
