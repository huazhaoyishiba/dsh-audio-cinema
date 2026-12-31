import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, launchBrowser, buildReactBundle, openUiPage, playFirstTrack } from './helpers/ui-browser.mjs';

// 真实 Chromium 的播放交互回归：真实 React DOM + 构建产物 lib/client.js，
// 仅 RPC 用内存模拟、媒体用静音 WAV、播放进度用可控时钟推进。
// 浏览器不可用时整组跳过；`npx playwright-core install chromium` 后即可运行。

let browser = null;
let browserReason = '';
let reactBundle = '';
const baseline = { generatedAt: new Date().toISOString(), node: process.version, samples: {} };

function flushBaseline() {
  try {
    mkdirSync(resolve(ROOT, '.test-results'), { recursive: true });
    writeFileSync(resolve(ROOT, '.test-results/ui-playback-baseline.json'), JSON.stringify(baseline, null, 2));
  } catch { /* 性能记录是本地验证材料，写入失败不影响回归断言 */ }
}

before(async () => {
  const result = await launchBrowser();
  if (!result.browser) { browserReason = result.reason; return; }
  browser = result.browser;
  reactBundle = await buildReactBundle();
  baseline.browser = await browser.version();
});

after(async () => {
  if (browser) await browser.close();
  flushBaseline();
});

function uiTest(name, fn) {
  test(name, async (t) => {
    if (!browser) return t.skip(`Chromium 不可用：${browserReason}`);
    await fn(t);
  });
}

const VIEWPORTS = [
  { label: 'desktop', width: 1280, height: 800 },
  { label: 'narrow', width: 480, height: 820 },
];

const round = (value) => Math.round(value * 10) / 10;

for (const viewport of VIEWPORTS) {
  uiTest(`播放交互（${viewport.label}）：打开歌单后返回，分类、视图与滚动位置保持不变`, async (t) => {
    const { context, page, errors } = await openUiPage(browser, reactBundle, { viewport });
    try {
      await page.evaluate(() => window.__harness.mountMain());
      await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);

      await page.locator('.ac-genre-trigger').click();
      await page.locator('.ac-genre-popup .ac-genre').filter({ hasText: /^情歌$/ }).first().click();
      await page.waitForFunction(() => document.querySelector('.ac-genre-trigger')?.textContent.includes('情歌')
        && document.querySelectorAll('.ac-playlist-card').length === 80);
      assert.equal(await page.locator('.ac-layout-switch button[aria-label="卡片视图"]').getAttribute('aria-pressed'), 'true');
      await page.waitForSelector('.ac-catalog-grid');

      const catalogScroll = await page.evaluate(async () => {
        const catalog = document.querySelector('.ac-catalog');
        catalog.scrollTop = 420;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return catalog.scrollTop;
      });
      assert.ok(catalogScroll > 300, '歌单目录应能滚动到目标位置');

      // 点一张视口外的卡片（真实点击会先滚动目录，这里直接触发卡片点击以保留滚动位置基线）。
      await page.evaluate(() => document.querySelectorAll('.ac-playlist-card')[20].click());
      await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-detail .ac-row').length === 120);
      const detailScroll = await page.evaluate(async () => {
        const view = document.querySelector('.ac-playlist-detail .ac-view');
        view.scrollTop = 300;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return view.scrollTop;
      });
      assert.ok(detailScroll > 200, '歌单详情应能独立滚动');

      await page.locator('.ac-playlist-back').click();
      await page.waitForSelector('.ac-playlist-detail', { state: 'detached' });
      const restored = await page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const catalog = document.querySelector('.ac-catalog');
        return {
          scrollTop: catalog.scrollTop,
          tag: document.querySelector('.ac-genre-trigger').textContent,
          grid: document.querySelector('.ac-layout-switch button[aria-label="卡片视图"]').getAttribute('aria-pressed'),
          cards: document.querySelectorAll('.ac-playlist-card').length,
        };
      });
      assert.ok(restored.tag.includes('情歌'), '分类筛选保持不变');
      assert.equal(restored.grid, 'true', '卡片视图保持不变');
      assert.equal(restored.cards, 80, '返回后歌单列表保持已加载状态');
      assert.ok(Math.abs(restored.scrollTop - catalogScroll) <= 2, `滚动位置保持：期望 ${catalogScroll}，实际 ${restored.scrollTop}`);
      assert.deepEqual(errors.map((error) => error.message), []);
      t.diagnostic(`${viewport.label}: 目录滚动 ${catalogScroll}px → 详情 ${detailScroll}px → 返回 ${restored.scrollTop}px`);
    } finally {
      await context.close();
    }
  });

  uiTest(`播放交互（${viewport.label}）：30 秒连续进度只重渲染进度订阅者，并记录基线`, async (t) => {
    const { context, page, errors } = await openUiPage(browser, reactBundle, { viewport });
    try {
      await page.evaluate(() => window.__harness.mountMain());
      await playFirstTrack(page);
      await page.waitForTimeout(250);

      await page.evaluate(() => window.__installFakePlaybackClock());
      const run = await page.evaluate(() => window.__advancePlayback(120, 0.25));
      for (const name of ['CinemaApp', 'MusicShell', 'PlaylistHome', 'PlaylistCatalog', 'PlaylistDetail', 'TrackRow', 'QueuePanel', 'LyricsOverlay', 'FloatingReturn', 'FloatingLyrics']) {
        assert.equal(run.delta[name] || 0, 0, `只有进度变化时 ${name} 不应重新渲染`);
      }
      assert.ok((run.delta.PlayBar || 0) >= 108, '播放条应随进度更新（连续事件可被 React 合并，允许少量合并）');
      assert.equal(await page.evaluate(() => document.querySelector('audio').paused), false, '模拟推进进度不影响真实播放状态');
      assert.deepEqual(errors.map((error) => error.message), []);

      const detailSample = {
        viewport: `${viewport.width}x${viewport.height}`,
        updates: 120,
        playbackSeconds: 30,
        elapsedMs: round(run.elapsedMs),
        avgMsPerUpdate: round(run.elapsedMs / 120),
        renders: run.delta,
      };
      baseline.samples[`${viewport.label}/playlist-detail`] = detailSample;
      flushBaseline();
      t.diagnostic(`${viewport.label} 歌单详情 120 曲目 · 30s 进度 120 次 · ${detailSample.elapsedMs}ms · PlayBar ${run.delta.PlayBar} 次 · 列表 0 次`);

      // 离开音影院面板进入其它工作区：收纳态不应跟随进度刷新。
      await page.evaluate(() => {
        window.__harness.unmountMain();
        window.__harness.setActivePanel('other');
      });
      await page.waitForSelector('.audio-cinema-float-widget .acw-float-btn');
      const collapsed = await page.evaluate(() => window.__advancePlayback(30, 0.25));
      assert.equal(collapsed.delta.FloatingReturn || 0, 0, '收纳态悬浮播放器不订阅进度');
      assert.equal(collapsed.delta.FloatingLyrics || 0, 0, '悬浮歌词未开启时不跟随进度刷新');

      await page.locator('.acw-float-btn').click();
      await page.waitForSelector('.acw-card');
      const expanded = await page.evaluate(() => window.__advancePlayback(60, 0.25));
      assert.ok((expanded.delta.FloatingReturn || 0) >= 54, '展开态悬浮播放器随进度更新');
      assert.equal(expanded.delta.PlayBar || 0, 0, '主面板卸载后不再渲染播放条');
      assert.equal(await page.locator('.acw-title').textContent(), '歌单5000 曲目1');
      const floatingSample = {
        viewport: `${viewport.width}x${viewport.height}`,
        updates: 60,
        playbackSeconds: 15,
        elapsedMs: round(expanded.elapsedMs),
        avgMsPerUpdate: round(expanded.elapsedMs / 60),
        renders: expanded.delta,
      };
      baseline.samples[`${viewport.label}/floating-expanded`] = floatingSample;
      flushBaseline();
      t.diagnostic(`${viewport.label} 悬浮播放器展开 · 15s 进度 60 次 · ${floatingSample.elapsedMs}ms · FloatingReturn ${expanded.delta.FloatingReturn} 次`);
      assert.deepEqual(errors.map((error) => error.message), []);
    } finally {
      await context.close();
    }
  });
}

for (const viewport of VIEWPORTS) {
  uiTest(`主题与层级（${viewport.label}）：浅色/深色主题稳定，分类弹层与设置面板不越界，卸载恢复宿主`, async (t) => {
    const { context, page, errors } = await openUiPage(browser, reactBundle, { viewport });
    try {
      await page.evaluate(() => window.__harness.mountMain());
      await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);
      const light = await page.evaluate(() => {
        const root = document.querySelector('.ac-root');
        const style = getComputedStyle(root);
        return {
          bg: style.backgroundColor,
          panel: style.getPropertyValue('--ac-panel').trim(),
          focus: style.getPropertyValue('--ac-focus-color').trim(),
          radius: style.getPropertyValue('--ac-radius-md').trim(),
          hostClass: document.body.classList.contains('audio-cinema-host-theme'),
        };
      });
      assert.equal(light.hostClass, true, '挂载音影院期间启用宿主外壳主题类');
      assert.equal(light.radius, '10px');
      assert.ok(light.focus.length > 0, '共享焦点色令牌可用');

      await page.locator('.ac-genre-trigger').click();
      await page.waitForSelector('.ac-genre-popup');
      const lightPopup = await page.evaluate(() => {
        const popup = document.querySelector('.ac-genre-popup').getBoundingClientRect();
        const playbar = document.querySelector('.ac-playbar').getBoundingClientRect();
        return { left: popup.left, right: popup.right, bottom: popup.bottom, playbarTop: playbar.top, width: window.innerWidth, height: window.innerHeight };
      });
      assert.ok(lightPopup.left >= -1 && lightPopup.right <= lightPopup.width + 1, '分类弹层不超出视口');
      assert.ok(lightPopup.bottom <= lightPopup.playbarTop + 1, '分类弹层不遮挡播放器');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.ac-genre-popup', { state: 'detached' });

      await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''));
      await page.waitForTimeout(50);
      const dark = await page.evaluate(() => {
        const style = getComputedStyle(document.querySelector('.ac-root'));
        return { bg: style.backgroundColor, panel: style.getPropertyValue('--ac-panel').trim(), color: style.color };
      });
      assert.notEqual(dark.bg, light.bg, '深色主题切换面板底色');
      assert.notEqual(dark.panel, light.panel, '深色主题切换面板变量');

      await page.locator('.ac-toolbar button[data-settings-trigger]').click();
      await page.waitForSelector('.ac-settings-layer');
      const settings = await page.evaluate(() => {
        const sheet = document.querySelector('.ac-settings-sheet').getBoundingClientRect();
        const layer = getComputedStyle(document.querySelector('.ac-settings-layer'));
        return { left: sheet.left, right: sheet.right, top: sheet.top, bottom: sheet.bottom, zIndex: Number(layer.zIndex), width: window.innerWidth, height: window.innerHeight };
      });
      assert.ok(settings.left >= -1 && settings.right <= settings.width + 1, '设置面板水平不越界');
      assert.ok(settings.top >= -1 && settings.bottom <= settings.height + 1, '设置面板垂直不越界');
      assert.ok(settings.zIndex >= 80, `设置面板应位于高层级，实际 z-index=${settings.zIndex}`);
      await page.locator('.ac-settings-layer button[aria-label="关闭设置"]').click();
      await page.waitForSelector('.ac-settings-layer', { state: 'detached' });

      await page.locator('.ac-genre-trigger').click();
      const darkPopup = await page.evaluate(() => {
        const popup = document.querySelector('.ac-genre-popup').getBoundingClientRect();
        const playbar = document.querySelector('.ac-playbar').getBoundingClientRect();
        return { left: popup.left, right: popup.right, bottom: popup.bottom, playbarTop: playbar.top, width: window.innerWidth };
      });
      assert.ok(darkPopup.left >= -1 && darkPopup.right <= darkPopup.width + 1, '深色主题下分类弹层不越界');
      assert.ok(darkPopup.bottom <= darkPopup.playbarTop + 1, '深色主题下分类弹层不遮挡播放器');
      await page.keyboard.press('Escape');
      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth, inner: window.innerWidth,
        root: document.querySelector('.ac-root').scrollWidth, rootClient: document.querySelector('.ac-root').clientWidth,
      }));
      assert.ok(overflow.doc <= overflow.inner + 1, '页面无横向溢出');
      assert.ok(overflow.root <= overflow.rootClient + 1, '面板无横向溢出');

      await page.evaluate(() => window.__harness.unmountMain());
      const after = await page.evaluate(() => ({
        hostClass: document.body.classList.contains('audio-cinema-host-theme'),
        root: !!document.querySelector('.ac-root'),
      }));
      assert.equal(after.hostClass, false, '退出音影院后移除宿主主题类');
      assert.equal(after.root, false);
      assert.deepEqual(errors.map((error) => error.message), []);
      t.diagnostic(`${viewport.label}: 浅色/深色主题切换、分类弹层、设置面板、横向溢出与宿主主题类清理通过`);
    } finally {
      await context.close();
    }
  });
}

uiTest('歌单分页（desktop）：不再显示排序提示，追加去重，失败可重试', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    viewport: { width: 1280, height: 800 },
    harnessOptions: { playlistTotal: 100, playlistFailPages: [2], playlistDuplicateFirst: true },
  });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);
    assert.equal(await page.locator('.ac-catalog-note').count(), 0, '目录顶部不再显示排序依据提示');
    assert.doesNotMatch(await page.locator('body').textContent(), /排序依据/);
    const orderTitle = await page.locator('.ac-playlist-menu > button').filter({ hasText: /^最热$/ }).getAttribute('title');
    assert.match(orderTitle, /已加载的歌单按播放量从高到低排序/);

    // 滚动到底触发第二页：先失败保留已有列表，再点重试成功后去重追加。
    await page.evaluate(async () => {
      const catalog = document.querySelector('.ac-catalog');
      catalog.scrollTop = catalog.scrollHeight;
      catalog.dispatchEvent(new Event('scroll'));
      await new Promise((done) => setTimeout(done, 120));
    });
    await page.waitForSelector('.ac-catalog-more-error');
    assert.match(await page.locator('.ac-catalog-more-error').textContent(), /第 2 页歌单暂时不可用/);
    assert.equal(await page.locator('.ac-playlist-card').count(), 80, '加载更多失败时保留已加载列表');
    await page.locator('.ac-catalog-more-error button').click();
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 100);
    assert.equal(await page.locator('.ac-catalog-note').count(), 0);
    const names = await page.evaluate(() => [...document.querySelectorAll('.ac-playlist-card strong')].map((node) => node.textContent));
    assert.equal(names.length, 100);
    assert.equal(new Set(names).size, 100, '追加分页时按歌单 ID 去重');
    assert.equal(await page.locator('.ac-more').count(), 0, '全部加载后不再显示加载更多哨兵');

    await page.locator('.ac-playlist-menu > button').filter({ hasText: /^最热$/ }).click();
    await page.waitForFunction(() => document.querySelector('.ac-playlist-menu > button[aria-pressed="true"]')?.textContent.trim() === '最热');
    assert.equal(await page.locator('.ac-catalog-note').count(), 0);
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic('歌单分页：80→100 条追加去重，第 2 页失败后重试成功，排序提示已移除');
  } finally {
    await context.close();
  }
});

uiTest('歌单分页（desktop）：加载更多只追加新页，不重排已有列表', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    viewport: { width: 1280, height: 800 },
    harnessOptions: { playlistTotal: 160, playlistPageTwoNewer: true },
  });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await page.locator('.ac-layout-switch button[aria-label="列表视图"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-row').length === 80);
    const before = await page.evaluate(() => [...document.querySelectorAll('.ac-playlist-row strong')].map((node) => node.textContent));
    assert.equal(before[0], '分类366 歌单 1');
    assert.equal(before[79], '分类366 歌单 80');

    await page.evaluate(async () => {
      const catalog = document.querySelector('.ac-catalog');
      catalog.scrollTop = catalog.scrollHeight;
      catalog.dispatchEvent(new Event('scroll'));
      await new Promise((done) => setTimeout(done, 120));
    });
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-row').length === 160);
    const after = await page.evaluate(() => [...document.querySelectorAll('.ac-playlist-row strong')].map((node) => node.textContent));
    assert.deepEqual(after.slice(0, 80), before, '加载更多不能移动已经显示的歌单');
    assert.equal(after[80], '分类366 歌单 81', '新页排序后追加在已有列表末尾');
    assert.equal(after[159], '分类366 歌单 160');

    await page.evaluate(() => { window.__harness.unmountMain(); window.__harness.mountMain(); });
    await page.waitForSelector('.ac-playlist-row');
    assert.deepEqual(await page.locator('.ac-playlist-row strong').allTextContents(), after);
    assert.equal(await page.evaluate(() => window.__harness.calls.filter(([name]) => name === 'playlists').length), 2);

    // 用户主动切换排序时，才对当前已加载的全部歌单重新排序。
    await page.locator('.ac-playlist-menu > button').filter({ hasText: /^最热$/ }).click();
    await page.waitForFunction(() => document.querySelector('.ac-playlist-row strong')?.textContent === '分类366 歌单 81');
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic('歌单分页：追加新页保持已有 80 条顺序，仅切换排序时重排当前列表');
  } finally {
    await context.close();
  }
});

uiTest('歌单分页（desktop）：切换分类时丢弃旧页请求', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    viewport: { width: 1280, height: 800 },
    harnessOptions: { playlistTotal: 80, playlistDelaysByTag: { 2200: 400, 366: 20 } },
  });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);
    await page.locator('.ac-genre-trigger').click();
    await page.locator('.ac-genre-popup .ac-genre').filter({ hasText: /^情歌$/ }).first().click();
    await page.waitForFunction(() => document.querySelector('.ac-genre-trigger')?.textContent.includes('情歌'));
    // 情歌的旧页请求仍在途中，立即切回运动。
    await page.locator('.ac-genre-trigger').click();
    await page.locator('.ac-genre-popup .ac-genre').filter({ hasText: /^运动$/ }).first().click();
    await page.waitForTimeout(700);
    assert.match(await page.locator('.ac-genre-trigger').textContent(), /运动/);
    const names = await page.evaluate(() => [...document.querySelectorAll('.ac-playlist-card strong')].map((node) => node.textContent));
    assert.equal(names.length, 80);
    assert.ok(names.every((name) => name.startsWith('分类366 ')), '旧分类的晚到响应不得覆盖新分类列表');
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic('切换分类后旧页请求完成，但页面仍显示新分类的 80 条歌单');
  } finally {
    await context.close();
  }
});

uiTest('平台能力（desktop）：不支持歌单的平台仍可搜索，切回后分类与曲目来源不混用', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, { viewport: { width: 1280, height: 800 } });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);
    await page.locator('.ac-select-scope .ac-select-trigger').click();
    await page.locator('.ac-select-scope .ac-select-option').filter({ hasText: 'QQ音乐' }).click();
    await page.waitForFunction(() => document.querySelector('.ac-playlist-home') === null
      && document.querySelector('.ac-empty-title')?.textContent === '搜索歌曲');
    assert.ok(await page.locator('button').filter({ hasText: '浏览歌单' }).count() > 0, '非歌单平台给出切换歌单平台的入口');

    await page.locator('.ac-search-input').fill('测试歌曲');
    await page.waitForFunction(() => document.querySelectorAll('.ac-list .ac-row').length === 2, null, { timeout: 4000 });
    const searchCall = await page.evaluate(() => [...window.__harness.calls].reverse().find((call) => Array.isArray(call) && call[0] === 'search'));
    assert.equal(searchCall[1].provider, 'tx', '切换到不支持歌单的平台后仍按该平台搜索歌曲');

    await page.locator('.ac-search-input').fill('');
    await page.waitForFunction(() => document.querySelector('.ac-playlist-home') === null);
    await page.locator('button').filter({ hasText: '浏览歌单' }).click();
    await page.waitForSelector('.ac-playlist-home .ac-playlist-card');
    let calls = await page.evaluate(() => window.__harness.calls);
    const playlistCalls = calls.filter((call) => Array.isArray(call) && call[0] === 'playlists');
    assert.ok(playlistCalls.length > 0 && playlistCalls.every((call) => call[1].provider === 'kw'), '歌单请求始终携带歌单平台编号');
    assert.equal(playlistCalls.some((call) => call[1].provider === 'tx'), false, '不会把酷我分类编号发给不支持歌单的平台');

    await page.locator('.ac-genre-trigger').click();
    await page.locator('.ac-genre-popup .ac-genre').filter({ hasText: /^情歌$/ }).first().click();
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);
    await page.locator('.ac-playlist-card').first().click();
    await page.waitForSelector('.ac-playlist-detail .ac-row');
    calls = await page.evaluate(() => window.__harness.calls);
    const trackCall = [...calls].reverse().find((call) => Array.isArray(call) && call[0] === 'playlistTracks');
    assert.equal(trackCall[1].provider, 'kw', '歌单曲目请求沿用该歌单平台');
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic('切到 QQ音乐 后可正常搜索；切回酷我音乐后分类与曲目请求均带 provider=kw');
  } finally {
    await context.close();
  }
});

uiTest('共享控件（desktop）：加载动画由打包后的 ClipLoader 渲染并注入关键帧', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    viewport: { width: 1280, height: 800 },
    harnessOptions: { playlistDelayMs: 800 },
  });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForSelector('.ac-loading .ac-ui-spinner', { timeout: 1500 });
    const spinner = await page.evaluate(() => {
      const element = document.querySelector('.ac-loading .ac-ui-spinner');
      const styles = [...document.querySelectorAll('style')].map((node) => node.textContent || '').join('\n');
      const rect = element.getBoundingClientRect();
      return {
        className: element.className,
        animation: getComputedStyle(element).animationName,
        width: rect.width,
        keyframes: /ClipLoader-clip/.test(styles),
      };
    });
    assert.match(spinner.className, /ac-ui-spinner/);
    assert.ok(spinner.width > 0, '加载动画应有实际尺寸');
    assert.match(spinner.animation, /ClipLoader-clip/);
    assert.equal(spinner.keyframes, true, 'ClipLoader 关键帧应注入页面');
    await page.waitForFunction(() => document.querySelectorAll('.ac-playlist-card').length === 80);
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic(`ClipLoader 已渲染：${spinner.width}px · animation=${spinner.animation}`);
  } finally {
    await context.close();
  }
});

uiTest('影视播放（desktop）：快速选集只播最后一次，关闭/切回音乐后可恢复集数与进度', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    viewport: { width: 1280, height: 800 },
    harnessOptions: { filmPlayDelays: [350, 60] },
  });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForSelector('.ac-playlist-card');
    await page.locator('.ac-toolbar button[data-nav="film"]').click();
    await page.waitForSelector('.af-root');
    await page.waitForSelector('.af-grid .af-card');
    await page.locator('.af-grid .af-card').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.af-detail .af-ep').length === 2);

    // 同一事件循环内连续点两集（模拟快速连点）：第一集请求慢、第二集请求快，最终只能播放第二集。
    await page.evaluate(() => {
      const episodes = document.querySelectorAll('.af-detail .af-ep');
      episodes[0].click();
      episodes[1].click();
    });
    await page.waitForSelector('.af-stage:not([hidden])');
    await page.waitForFunction(() => {
      const video = document.querySelector('.af-video');
      return !!video && !video.paused && video.duration > 1;
    });
    await page.waitForTimeout(450);
    const stageSub = await page.locator('.af-stage-sub').textContent();
    assert.match(stageSub, /线路A · 第2集/, '快速连续选集后只保留最后一次选择');
    const currentEpisode = await page.evaluate(() => document.querySelector('.af-video')?.src.startsWith('data:audio/wav'));
    assert.equal(currentEpisode, true);

    // 收起播放页：暂停但保留“继续观看”，再次打开继续播放。
    await page.locator('.af-stage-close').click();
    await page.waitForFunction(() => !document.querySelector('.af-nowbar').hasAttribute('hidden'));
    assert.equal(await page.evaluate(() => document.querySelector('.af-video').paused), true);
    await page.locator('.af-nowbar .af-btn.is-primary').click();
    await page.waitForSelector('.af-stage:not([hidden])');
    await page.waitForFunction(() => document.querySelector('.af-video') && !document.querySelector('.af-video').paused);

    // 看到约 12 秒后切回音乐：影视卸载，视频停止并保存进度。
    await page.evaluate(() => { document.querySelector('.af-video').currentTime = 12; });
    await page.waitForTimeout(150);
    await page.locator('.af-stage-switch').click();
    await page.waitForSelector('.ac-confirm-dialog');
    assert.equal(await page.locator('.ac-confirm-title').textContent(), '切换到音乐？');
    assert.equal(await page.locator('.ac-confirm-info strong').textContent(), '测试影片');
    assert.equal(await page.locator('.ac-confirm-info span').textContent(), '第2集');
    await page.getByRole('button', { name: '停止并切换' }).click();
    await page.waitForSelector('.af-root', { state: 'detached' });
    await page.waitForSelector('.ac-root');
    assert.equal(await page.locator('.af-video').count(), 0, '切回音乐后视频元素卸载');

    // 重新打开影视，从历史记录继续：恢复第 2 集和约 12 秒的进度。
    await page.locator('.ac-toolbar button[data-nav="film"]').click();
    await page.waitForSelector('.af-root');
    await page.locator('.af-root .ac-toolbar button[data-nav="history"]').click();
    await page.waitForSelector('.af-history-card .af-card');
    await page.locator('.af-history-card .af-card').first().click();
    await page.waitForSelector('.af-stage:not([hidden])');
    await page.waitForFunction(() => {
      const video = document.querySelector('.af-video');
      return !!video && !video.paused && video.currentTime >= 10 && video.duration > 1;
    });
    const resumedSub = await page.locator('.af-stage-sub').textContent();
    assert.match(resumedSub, /线路A · 第2集/, '重新打开恢复上次集数');
    const resumedTime = await page.evaluate(() => document.querySelector('.af-video').currentTime);
    assert.ok(resumedTime >= 10, `重新打开恢复上次进度，实际 ${resumedTime}`);
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic(`影视快速选集/关闭/切换/恢复通过，恢复进度约 ${Math.round(resumedTime)}s`);
  } finally {
    await context.close();
  }
});

uiTest('播放交互（desktop）：拖动进度同步歌词，歌词页与悬浮歌词跟随进度', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, { viewport: { width: 1280, height: 800 } });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await playFirstTrack(page, { openLyrics: true });
    await page.waitForFunction(() => document.querySelectorAll('.ac-lyric-line').length === 15);
    assert.equal(await page.locator('.ac-lyric-line.is-current').textContent(), '第 1 句');

    // 通过真实 range 控件拖动到一半后松手。
    await page.evaluate(() => {
      const input = document.querySelector('.ac-progress');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, '500');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      input.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    });
    await page.waitForFunction(() => document.querySelector('.ac-lyric-line.is-current')?.textContent === '第 8 句');
    await page.waitForTimeout(300);
    const seeked = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return { currentTime: audio.currentTime, duration: audio.duration };
    });
    assert.ok(seeked.currentTime >= 17 && seeked.currentTime <= 19.5, `拖动到 50% 后应跳到约 18s，实际 ${seeked.currentTime}`);
    assert.ok(Math.abs(seeked.duration - 36) < 0.5);

    await page.evaluate(() => {
      window.__installFakePlaybackClock(document.querySelector('audio').currentTime);
      window.__harness.renderOverlays();
    });
    await page.waitForTimeout(100);
    const lyricsRun = await page.evaluate(() => window.__advancePlayback(60, 0.25));
    await page.waitForFunction(() => document.querySelector('.ac-lyric-line.is-current')?.textContent === '第 14 句');
    for (const name of ['CinemaApp', 'MusicShell', 'PlaylistHome', 'PlaylistCatalog', 'PlaylistDetail', 'TrackRow']) {
      assert.equal(lyricsRun.delta[name] || 0, 0, `歌词页跟随进度时 ${name} 不应重新渲染`);
    }
    assert.ok((lyricsRun.delta.PlayBar || 0) >= 54);
    assert.ok((lyricsRun.delta.LyricsOverlay || 0) >= 54);
    baseline.samples['desktop/lyrics-overlay'] = {
      viewport: '1280x800', updates: 60, playbackSeconds: 15,
      elapsedMs: round(lyricsRun.elapsedMs), avgMsPerUpdate: round(lyricsRun.elapsedMs / 60), renders: lyricsRun.delta,
    };
    flushBaseline();
    t.diagnostic(`desktop 歌词页 · 15s 进度 60 次 · ${round(lyricsRun.elapsedMs)}ms · LyricsOverlay ${lyricsRun.delta.LyricsOverlay} 次 · 列表 0 次`);

    // 开启悬浮歌词，确认与歌词页当前句一致并跟随进度。
    await page.locator('.ac-lyric-toggle').click();
    await page.waitForSelector('[data-audio-cinema-lyrics="true"]');
    await page.waitForFunction(() => document.querySelector('.aclf-current')?.textContent === '第 14 句');
    await page.waitForTimeout(100);
    const floatRun = await page.evaluate(() => window.__advancePlayback(8, 0.25));
    await page.waitForFunction(() => document.querySelector('.aclf-current')?.textContent === '第 15 句');
    assert.ok((floatRun.delta.FloatingLyrics || 0) > 0, '悬浮歌词随进度更新');
    assert.equal(floatRun.delta.FloatingReturn || 0, 0, '音影院面板内不渲染悬浮播放器进度');
    for (const name of ['PlaylistDetail', 'TrackRow', 'MusicShell', 'CinemaApp']) {
      assert.equal(floatRun.delta[name] || 0, 0, `悬浮歌词跟随进度时 ${name} 不应重新渲染`);
    }
    baseline.samples['desktop/floating-lyrics'] = {
      viewport: '1280x800', updates: 8, playbackSeconds: 2,
      elapsedMs: round(floatRun.elapsedMs), avgMsPerUpdate: round(floatRun.elapsedMs / 8), renders: floatRun.delta,
    };
    flushBaseline();

    // 关闭后即使进度继续变化，悬浮歌词也不再重渲染。
    await page.locator('.audio-cinema-lyric-float').hover();
    await page.locator('.aclf-tool-btn[aria-label="关闭悬浮歌词"]').click();
    await page.waitForSelector('[data-audio-cinema-lyrics="true"]', { state: 'detached' });
    const hiddenRun = await page.evaluate(() => window.__advancePlayback(20, 0.25));
    assert.equal(hiddenRun.delta.FloatingLyrics || 0, 0, '关闭悬浮歌词后停止进度订阅刷新');
    assert.ok((hiddenRun.delta.LyricsOverlay || 0) > 0, '歌词详情页仍在跟随进度');
    assert.deepEqual(errors.map((error) => error.message), []);
  } finally {
    await context.close();
  }
});

uiTest('播放交互（desktop）：切换工作区不重启音频、不累积音频元素与监听器，卸载后停止', async (t) => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, { viewport: { width: 1280, height: 800 } });
  try {
    await page.evaluate(() => {
      window.__harness.mountMain();
      window.__harness.renderOverlays();
    });
    await playFirstTrack(page);
    const initial = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      audio.__probe = 'same-instance';
      window.__lastAudio = audio;
      return {
        listeners: window.__mediaListenerCount(audio),
        elements: document.querySelectorAll('audio').length,
        paused: audio.paused,
        time: audio.currentTime,
      };
    });
    assert.equal(initial.elements, 1);
    assert.equal(initial.paused, false);

    await page.evaluate(() => window.__harness.unmountMain());
    await page.waitForTimeout(400);
    const away = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return {
        same: audio?.__probe === 'same-instance',
        paused: audio?.paused,
        time: audio?.currentTime ?? 0,
        elements: document.querySelectorAll('audio').length,
        listeners: window.__mediaListenerCount(audio),
      };
    });
    assert.equal(away.same, true, '离开音影院后仍使用同一个 audio 元素');
    assert.equal(away.paused, false, '离开音影院面板不暂停音乐');
    assert.ok(away.time > initial.time, '离开面板期间播放进度继续推进');
    assert.equal(away.elements, 1);

    await page.evaluate(() => window.__harness.setActivePanel('other'));
    await page.waitForSelector('.audio-cinema-float-widget .acw-float-btn');
    for (let i = 0; i < 5; i += 1) {
      await page.evaluate(() => window.__harness.mountMain());
      await page.waitForSelector('.ac-root');
      await page.evaluate(() => window.__harness.unmountMain());
    }
    await page.evaluate(() => window.__harness.setActivePanel('audio-cinema'));
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForSelector('.ac-root');
    const final = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return {
        same: audio?.__probe === 'same-instance',
        paused: audio?.paused,
        elements: document.querySelectorAll('audio').length,
        listeners: window.__mediaListenerCount(audio),
      };
    });
    assert.equal(final.same, true, '反复切换工作区不重建 audio');
    assert.equal(final.elements, 1, '反复切换工作区不增加 audio 元素');
    assert.equal(final.listeners, initial.listeners, '反复切换工作区不增加或丢失音频事件监听器');
    assert.equal(final.paused, false, '返回音影院后音乐继续播放');

    // 悬浮播放器与主面板共享同一播放状态。
    await page.evaluate(() => window.__harness.setActivePanel('other'));
    await page.waitForSelector('.acw-float-btn');
    await page.locator('.acw-float-btn').click();
    await page.waitForSelector('.acw-card');
    assert.equal(await page.locator('.acw-title').textContent(), '歌单5000 曲目1');
    assert.equal(await page.locator('.acw-list-count').textContent(), '120 首', '悬浮播放器与主面板队列一致');
    assert.equal(await page.locator('.acw-row').count(), 120);
    const playButton = page.locator('.acw-ctl-play');
    await playButton.click();
    await page.waitForFunction(() => document.querySelector('audio').paused === true);
    await page.waitForFunction(() => document.querySelector('.acw-ctl-play')?.getAttribute('aria-label') === '播放');
    await page.locator('.acw-ctl-play').click();
    await page.waitForFunction(() => document.querySelector('audio').paused === false);
    await page.evaluate(() => window.__harness.setActivePanel('audio-cinema'));
    await page.waitForSelector('.ac-playbar .ac-bar-title');
    assert.equal(await page.locator('.ac-playbar .ac-bar-title').textContent(), '歌单5000 曲目1');
    await page.waitForFunction(() => document.querySelector('.ac-playbar')?.classList.contains('is-playing'));
    assert.equal(await page.locator('.ac-playbar').getAttribute('class').then((value) => value.includes('is-playing')), true, '主面板恢复后保持播放状态');

    // 插件卸载：停止播放并移除 audio 元素。
    await page.evaluate(() => window.__harness.dispose());
    const disposed = await page.evaluate(() => ({
      paused: window.__lastAudio.paused,
      connected: document.body.contains(window.__lastAudio),
      elements: document.querySelectorAll('audio').length,
    }));
    assert.equal(disposed.paused, true, '卸载后音频停止');
    assert.equal(disposed.connected, false, '卸载后 audio 从文档移除');
    assert.equal(disposed.elements, 0);
    assert.deepEqual(errors.map((error) => error.message), []);
    t.diagnostic('切换工作区 5 轮：audio 元素 1 个、监听器数量不变、返回后继续播放；卸载后停止并移除');
  } finally {
    await context.close();
  }
});

uiTest('悬浮播放器三种样式切换保留音频、进度和搜索，记住样式并适配小窗口', async () => {
  const trackCover = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#cd6680"/></svg>');
  const { context, page, errors } = await openUiPage(browser, reactBundle, { harnessOptions: { trackCover } });
  try {
    await page.evaluate(() => {
      // about:blank 没有持久化存储，给浮窗提供内存替身。
      const data = new Map();
      Object.defineProperty(window, 'localStorage', { value: {
        getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key),
      } });
      window.__harness.mountMain();
      window.__harness.renderOverlays();
    });
    await playFirstTrack(page);
    await page.evaluate(() => {
      window.__audioBeforeStyle = document.querySelector('audio');
      window.__audioBeforeStyle.currentTime = 5;
      window.__harness.setActivePanel('other');
    });
    await page.locator('.acw-float-btn').click();
    const cycleStyle = page.locator('button.acw-style');
    await page.waitForSelector('.acw-breeze');
    assert.equal(await page.locator('.acw-tools select').count(), 0);
    assert.equal(await page.locator('.acw-card [aria-label="调节音量"], .acw-volume-pop').count(), 0);
    const aligned = await page.locator('.acw-breeze').evaluate(card => {
      const center = node => {
        const rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2;
      };
      const title = center(card.querySelector('.acw-title'));
      return [...card.querySelectorAll('.acw-tools button')].every(button => Math.abs(center(button) - title) < 1);
    });
    assert.ok(aligned, '顶部工具按钮与歌名垂直居中对齐');
    const centerOffset = await page.locator('.acw-card').evaluate(card => {
      const play = card.querySelector('.acw-ctl-play').getBoundingClientRect();
      const box = card.getBoundingClientRect();
      return Math.abs(play.left + play.width / 2 - box.left - box.width / 2);
    });
    assert.ok(centerOffset < 1, '歌词开关与播放模式对称，播放按钮仍居中');
    const lyrics = page.locator('.acw-lyric-toggle');
    assert.equal(await lyrics.textContent(), '词');
    await lyrics.click();
    await page.waitForSelector('[data-audio-cinema-lyrics="true"]');
    assert.equal(await lyrics.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.ac-lyric-toggle').getAttribute('aria-pressed'), 'true');
    await lyrics.click();
    await page.waitForSelector('[data-audio-cinema-lyrics="true"]', { state: 'detached' });
    assert.equal(await lyrics.getAttribute('aria-pressed'), 'false');
    await page.locator('.acw-search-input').fill('两难');
    await page.waitForFunction(() => document.querySelectorAll('.acw-row').length === 2);
    for (const layout of ['stack', 'vista', 'breeze', 'stack']) {
      await cycleStyle.click();
      await page.waitForSelector('.acw-' + layout);
      assert.equal(await page.locator('.acw-search-input').inputValue(), '两难');
      assert.equal(await page.locator('.acw-row').count(), 2);
      assert.equal(await page.evaluate(() => {
        const audio = document.querySelector('audio');
        return audio === window.__audioBeforeStyle && audio.currentTime >= 5 && !audio.paused;
      }), true);
    }
    await page.locator('.acw-cancel').click();
    assert.equal(await page.locator('.acw-row').count(), 120);
    assert.equal(await page.locator('.acw-list').evaluate(el => el.clientHeight), 288);
    await cycleStyle.press('Enter');
    await page.waitForFunction(() => document.querySelector('.acw-art img')?.naturalWidth === 80);
    assert.equal(await page.locator('.acw-list').count(), 0);
    await page.setViewportSize({ width: 320, height: 380 });
    await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''));
    await page.locator('.acw-controls [aria-label="播放队列"]').click();
    await page.waitForSelector('.acw-list');
    await page.waitForFunction(() => {
      const box = document.querySelector('.acw-card').getBoundingClientRect();
      return box.x >= 8 && box.y >= 8 && box.right <= innerWidth - 8 && box.bottom <= innerHeight - 8;
    });
    await page.locator('.acw-row').nth(1).click();
    await page.waitForFunction(() => document.querySelector('.acw-title')?.textContent === '歌单5000 曲目2');
    assert.equal(await page.locator('.acw-art img').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('audio-cinema.workspace-player-style')), 'vista');
    await page.evaluate(async () => {
      window.__harness.dispose();
      await window.__installCinemaHarness();
      window.__harness.mountMain();
      window.__harness.setActivePanel('other');
    });
    await page.locator('.acw-float-btn').click();
    await page.waitForSelector('.acw-vista');
    assert.equal(await cycleStyle.getAttribute('aria-label'), '切换样式到清爽常驻');
    assert.deepEqual(errors.map(e => e.message), []);
  } finally {
    await context.close();
  }
});

uiTest('播放中切换到影视：长曲名适配窄屏，取消继续播放，确认才暂停', async () => {
  const trackTitle = '一首很长的测试歌曲'.repeat(10);
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    harnessOptions: { trackTitle, trackArtist: '测试歌手', trackCover: 'data:image/png,invalid' },
  });
  try {
    await page.evaluate(() => window.__harness.mountMain());
    await playFirstTrack(page);
    const open = page.locator('.ac-toolbar button[data-nav="film"]');
    await open.click();
    await page.waitForSelector('.ac-confirm-dialog .ac-cover-fallback');
    await page.waitForFunction(() => document.activeElement.textContent === '继续听歌');
    assert.equal(await page.locator('.ac-confirm-info strong').textContent(), trackTitle);
    assert.equal(await page.locator('.ac-confirm-info span').textContent(), '测试歌手');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '暂停并切换');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.ac-confirm-dialog', { state: 'detached' });
    assert.equal(await page.locator('audio').evaluate(el => el.paused), false);
    await open.click();
    await page.setViewportSize({ width: 320, height: 520 });
    await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''));
    assert.equal(await page.locator('.ac-confirm-dialog').evaluate(el => el.scrollWidth === el.clientWidth), true);
    await page.getByRole('button', { name: '暂停并切换' }).click();
    await page.waitForSelector('.af-root');
    assert.equal(await page.locator('audio').evaluate(el => el.paused), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

uiTest('进入歌单详情后缩放不加载隐藏目录，影视期间隐藏悬浮歌词', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, { harnessOptions: { playlistTotal: 400 } });
  try {
    await page.evaluate(() => { window.__harness.mountMain(); window.__harness.renderOverlays(); });
    await playFirstTrack(page);
    await page.setViewportSize({ width: 1100, height: 780 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    assert.deepEqual(await page.evaluate(() => window.__harness.calls.filter(([name]) => name === 'playlists').map(([, input]) => input.page)), [1]);
    await page.locator('.ac-lyric-toggle').click();
    await page.waitForSelector('.audio-cinema-lyric-float');
    await page.locator('.ac-toolbar button[data-nav="film"]').click();
    await page.locator('.ac-confirm-dialog .is-primary').click();
    await page.waitForSelector('.af-root');
    await page.waitForSelector('.audio-cinema-lyric-float', { state: 'detached' });
    assert.equal(await page.locator('audio').evaluate(el => el.paused), true);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('主面板清空搜索后浮窗同步清空关键词和加载提示', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle);
  try {
    await page.evaluate(() => window.__harness.setActivePanel('other'));
    await page.locator('.acw-float-btn').click();
    await page.locator('.acw-search-input').fill('测试曲');
    await page.waitForSelector('.acw-row');
    await page.evaluate(() => { window.__harness.setActivePanel('audio-cinema'); window.__harness.mountMain(); });
    await page.locator('.ac-search-input').fill('');
    await page.waitForSelector('.ac-playlist-card');
    await page.evaluate(() => { window.__harness.unmountMain(); window.__harness.setActivePanel('other'); });
    await page.locator('.acw-float-btn').click();
    assert.equal(await page.locator('.acw-search-input').inputValue(), '');
    assert.doesNotMatch(await page.locator('.acw-list').textContent(), /正在搜索/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('影视切换搜索范围后忽略迟到的旧结果，并从第一页开始', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    harnessOptions: { holdSiteSearch: true },
  });
  try {
    page.setDefaultTimeout(5000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.locator('.ac-toolbar button[data-nav="film"]').click();
    await page.waitForSelector('.af-grid .af-card');
    const input = page.locator('.af-root .ac-search-input');
    await input.fill('测试');
    await input.press('Enter');
    await page.waitForFunction(() => !!window.__releaseFilmSearch);
    await page.locator('.ac-select-scope .ac-select-trigger:visible').click();
    await page.locator('.ac-select-scope .ac-select-option').filter({ hasText: '全部启用站点' }).click();
    await page.evaluate(() => {
      window.__releaseFilmSearch();
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    assert.equal(await page.locator('.af-search-result').count(), 0);
    assert.equal(await input.inputValue(), '测试');
    await input.press('Enter');
    await page.waitForSelector('.af-search-result .af-card');
    assert.equal(await page.locator('.af-search-result .af-group').count(), 1, '隐藏失败和无结果的站点');
    const requests = await page.evaluate(() => window.__harness.calls
      .filter(([name]) => name === 'filmSearch').map(([, data]) => [data.scope, data.page]));
    assert.deepEqual(requests, [['site', 1], ['all', 1]]);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('工作区重挂载及音乐影视往返，保留歌单、分类、详情和滚动位置，手动刷新才重取', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle);
  try {
    page.setDefaultTimeout(4000);
    const count = name => page.evaluate(key => window.__harness.calls.filter(([n]) => n === key).length, name);
    const remount = () => page.evaluate(() => {
      window.__harness.unmountMain();
      window.__harness.mountMain();
    });
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForSelector('.ac-playlist-card');
    await page.locator('.ac-catalog').evaluate(el => { el.scrollTop = 450; });
    await page.waitForFunction(() => document.querySelector('.ac-catalog').scrollTop === 450);
    await page.locator('.ac-playlist-card').nth(12).evaluate(el => el.click());
    await page.waitForSelector('.ac-playlist-detail .ac-row');
    await page.locator('.ac-playlist-detail .ac-view').evaluate(el => { el.scrollTop = 310; });
    await page.waitForFunction(() => document.querySelector('.ac-playlist-detail .ac-view').scrollTop === 310);
    await remount();
    await page.waitForSelector('.ac-playlist-detail .ac-row');
    assert.equal(await page.locator('.ac-playlist-detail .ac-view').evaluate(el => el.scrollTop), 310);
    await page.locator('.ac-playlist-back').click();
    assert.equal(await page.locator('.ac-catalog').evaluate(el => el.scrollTop), 450);
    assert.equal(await count('playlists'), 1);
    assert.equal(await count('playlistTracks'), 1);
    await page.locator('[data-nav="film"]:visible').click();
    await page.locator('.af-cat-tab').filter({ hasText: '电影' }).click();
    await page.locator('.af-grid .af-card').first().click();
    await page.waitForSelector('.af-detail-back');
    await page.locator('[data-nav="music"]:visible').click();
    await page.waitForSelector('.ac-catalog');
    await page.locator('[data-nav="film"]:visible').click();
    await page.waitForSelector('.af-detail-back');
    await remount();
    await page.locator('.af-detail-back').click();
    await page.waitForSelector('.af-grid .af-card');
    assert.equal(await page.locator('.af-cat-tab.is-active').textContent(), '电影');
    await page.locator('.af-cat-tab').filter({ hasText: '推荐' }).click();
    await page.locator('.af-cat-tab').filter({ hasText: '电影' }).click();
    for (const key of ['filmHome', 'filmBrowse', 'filmDetail', 'playlists']) assert.equal(await count(key), 1, key);
    await page.locator('.af-root [aria-label="刷新当前列表"]').click();
    await page.waitForSelector('.af-grid .af-card');
    assert.equal(await count('filmBrowse'), 2);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('会话内恢复影视搜索，插件重启只恢复模式、分类与布局', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, { harnessOptions: { storageOrigin: true } });
  try {
    page.setDefaultTimeout(4000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.locator('.ac-genre-trigger').click();
    await page.locator('.ac-genre-popup .ac-genre').filter({ hasText: /^情歌$/ }).first().click();
    await page.waitForSelector('.ac-catalog-grid .ac-playlist-card');
    await page.locator('.ac-layout-switch button[aria-label="列表视图"]').click();
    await page.waitForSelector('.ac-playlist-row');
    await page.locator('[data-nav="film"]:visible').click();
    await page.locator('.af-cat-tab').filter({ hasText: '电影' }).click();
    await page.waitForSelector('.af-grid .af-card');
    const search = page.locator('.af-root .ac-search-input');
    await search.fill('会话内关键词');
    await search.press('Enter');
    await page.waitForSelector('.af-search-result .af-card');
    await page.evaluate(() => { window.__harness.unmountMain(); window.__harness.mountMain(); });
    await page.waitForSelector('.af-search-result .af-card');
    assert.equal(await search.inputValue(), '会话内关键词');
    assert.equal(await page.evaluate(() => window.__harness.calls.filter(([name]) => name === 'filmSearch').length), 1);
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('会话内关键词')), false);
    await page.evaluate(async () => {
      window.__harness.dispose();
      document.body.replaceChildren();
      await window.__installCinemaHarness({});
      window.__harness.mountMain();
    });
    await page.waitForSelector('.af-home .af-card');
    assert.equal(await search.inputValue(), '');
    assert.equal(await page.locator('.af-cat-tab.is-active').textContent(), '电影');
    await page.locator('[data-nav="music"]:visible').click();
    await page.waitForSelector('.ac-playlist-row');
    assert.match(await page.locator('.ac-genre-trigger').textContent(), /情歌/);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('歌单过期后后台刷新，离线保留列表和滚动位置，重新进入可重试', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    harnessOptions: { failPlaylistRefresh: true },
  });
  try {
    page.setDefaultTimeout(4000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForSelector('.ac-playlist-card');
    await page.locator('.ac-catalog').evaluate(el => { el.scrollTop = 420; });
    await page.clock.setFixedTime(new Date(Date.now() + 11 * 60000));
    for (const count of [2, 3]) {
      await page.evaluate(() => { window.__harness.unmountMain(); window.__harness.mountMain(); });
      await page.waitForFunction(n => window.__harness.calls.filter(([name]) => name === 'playlists').length === n, count);
      assert.equal(await page.locator('.ac-playlist-card').count(), 80);
      assert.equal(await page.locator('.ac-catalog').evaluate(el => el.scrollTop), 420);
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('影视历史默认宫格，支持窄屏、记住列表、单条移除与确认清空', async () => {
  const filmHistory = Array.from({ length: 4 }, (_, i) => ({
    id: String(i), title: '测试影片 ' + i, siteId: 'site-a', videoId: String(i),
    episodeName: '第1集', updatedAt: Date.now(), progress: i ? 0 : 21, duration: 406,
  }));
  const { context, page, errors } = await openUiPage(browser, reactBundle, { harnessOptions: { filmHistory } });
  try {
    page.setDefaultTimeout(4000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.locator('[data-nav="film"]').click();
    await page.locator('.af-root [data-nav="history"]').click();
    const cards = page.locator('.af-history-card');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 4);
    const columns = () => cards.evaluateAll(nodes => new Set(nodes.map(node => node.offsetLeft)).size);
    assert.equal(await columns(), 4);
    assert.match(await cards.first().textContent(), /0:21 \/ 6:46/);
    assert.match(await cards.last().textContent(), /未开始/);
    const remove = cards.first().locator('.af-card-remove');
    const removalState = () => remove.evaluate(el => [getComputedStyle(el).opacity, getComputedStyle(el).pointerEvents]);
    await page.locator('.af-history-tools').hover();
    assert.deepEqual(await removalState(), ['0', 'none']);
    await cards.first().locator('.af-card').hover();
    assert.deepEqual(await removalState(), ['1', 'auto']);
    assert.equal(await cards.last().locator('.af-card-remove').evaluate(el => getComputedStyle(el).opacity), '0');
    assert.equal(await cards.first().locator('.af-history-play').evaluate(el => getComputedStyle(el).opacity), '1');
    await page.setViewportSize({ width: 520, height: 700 });
    assert.equal(await columns(), 3);
    await page.locator('.af-history-tools').hover();
    assert.deepEqual(await removalState(), ['0', 'none']);
    await cards.first().locator('.af-card').focus();
    await page.keyboard.press('Tab');
    assert.deepEqual(await removalState(), ['1', 'auto']);
    await cards.first().hover();
    await remove.click();
    await page.waitForFunction(() => document.querySelectorAll('.af-history-card').length === 3);
    await page.getByLabel('列表视图').click();
    await page.waitForSelector('.af-history-row');
    await page.evaluate(() => { window.__harness.unmountMain(); window.__harness.mountMain(); });
    await page.waitForSelector('.af-history-row');
    assert.equal(await page.locator('.af-history-row').count(), 3);
    await page.getByLabel('卡片视图').click();
    await page.getByText('清空历史', { exact: true }).click();
    assert.equal(await cards.count(), 3);
    await page.getByText('再点一次确认清空').click();
    await page.getByText('还没有观看记录').waitFor();
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('影视详情紧凑布局、简介展开与线路切换', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    viewport: { width: 980, height: 800 },
    harnessOptions: { filmDetail: { name: '暴富系统：我有999个新马甲 动态漫画', summary: '这是一段用来验证完整简介显示的文字。'.repeat(18) } },
  });
  try {
    page.setDefaultTimeout(4000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.locator('[data-nav="film"]').click();
    await page.locator('.af-grid .af-card').first().click();
    const top = page.locator('.af-detail-top');
    const summary = page.locator('.af-detail-summary');
    const toggle = page.locator('.af-summary-toggle');
    await toggle.waitFor();
    assert.ok((await top.boundingBox()).height <= 160);
    assert.equal((await summary.boundingBox()).height, 42);
    await toggle.click();
    assert.ok((await summary.boundingBox()).height > 42);
    await toggle.click();
    await page.locator('[data-line-index="1"]').click();
    assert.equal(await page.locator('.af-sub-label').textContent(), '共 1 集');
    assert.equal(await page.locator('.af-ep').count(), 1);
    const favorite = page.locator('.af-detail-favorite');
    const heartColor = () => favorite.locator('.af-icon').evaluate(el => getComputedStyle(el).color);
    const initialColor = await heartColor();
    await favorite.click();
    await page.waitForSelector('.af-detail-favorite[aria-pressed="true"]');
    assert.equal(await favorite.textContent(), '收藏');
    assert.equal(await heartColor(), 'rgb(225, 29, 72)');
    await favorite.click();
    await page.waitForSelector('.af-detail-favorite[aria-pressed="false"]');
    assert.equal(await favorite.textContent(), '收藏');
    assert.equal(await heartColor(), initialColor);
    await page.setViewportSize({ width: 420, height: 700 });
    assert.ok(await page.locator('.af-view').evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.locator('.af-detail-back').click();
    await page.waitForSelector('.af-home');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('影视收藏与历史在同一窗口使用等大紧凑卡片，记录较少时不拉伸', async () => {
  const items = Array.from({ length: 12 }, (_, i) => ({
    id: String(i), videoId: String(i), siteId: 'site-a', title: '测试长片名'.repeat(6),
    category: '动漫', episodeName: '第281集', updatedAt: Date.now(), progress: 21, duration: 406,
  }));
  const { context, page, errors } = await openUiPage(browser, reactBundle, {
    harnessOptions: { filmHistory: items.slice(0, 2), filmFavorites: items },
  });
  try {
    page.setDefaultTimeout(4000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.locator('[data-nav="film"]').click();
    const measure = async (nav, selector) => {
      await page.locator(`.af-root [data-nav="${nav}"]`).click();
      return page.locator(selector).first().evaluate(el => {
        const poster = el.querySelector('.af-poster');
        return [el.offsetWidth, el.offsetHeight, poster.offsetWidth, poster.offsetHeight];
      });
    };
    for (const width of [980, 520, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const favorites = await measure('favorites', '.af-fav-item');
      const history = await measure('history', '.af-history-card');
      assert.deepEqual(history, favorites);
      assert.ok(history[2] <= 156 && history[2] >= 130);
      assert.ok(Math.abs(history[3] - history[2] * 1.5) <= 1);
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

uiTest('音乐和影视刷新入口常驻，收藏、历史、详情分别刷新当前内容', async () => {
  const { context, page, errors } = await openUiPage(browser, reactBundle);
  try {
    page.setDefaultTimeout(4000);
    await page.evaluate(() => window.__harness.mountMain());
    await page.waitForSelector('.ac-playlist-card');
    const nav = name => page.locator(`.ac-toolbar [data-nav="${name}"]:visible`);
    const count = name => page.evaluate(key => window.__harness.calls.filter(([n]) => n === key).length, name);
    const refresh = async name => {
      const before = await count(name);
      await nav('refresh').click();
      await page.waitForFunction(([key, n]) => window.__harness.calls.filter(([k]) => k === key).length > n, [name, before]);
    };
    const x = (await nav('refresh').boundingBox()).x;
    for (const mode of ['music', 'film']) {
      if (mode === 'film') {
        await nav('film').click();
        await page.waitForSelector('.af-card');
      }
      for (const view of ['favorites', 'history']) {
        await nav(view).click();
        await refresh(mode === 'film' ? 'filmState' : 'state');
        await nav('refresh').click();
        await nav('refresh').click();
        await page.waitForSelector('.ac-message');
        assert.deepEqual(await page.locator('.ac-message-text').allTextContents(), ['已刷新']);
        assert.equal(await nav(view).getAttribute('aria-current'), 'page');
        assert.ok(Math.abs((await nav('refresh').boundingBox()).x - x) < 2);
      }
      await nav(mode).click();
    }
    await page.locator('.af-card').first().click();
    await page.locator('[data-line-index="1"]').click();
    await refresh('filmDetail');
    assert.equal(await page.locator('[data-line-index="1"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
