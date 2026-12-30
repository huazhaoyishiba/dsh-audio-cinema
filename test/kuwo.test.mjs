import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRecommendInput, parseRecommendResult } from '../src/protocol.mjs';
import { parseKuwoChart, parseKuwoCharts, parseKuwoHome, parseKuwoPlaylist, fetchKuwoChart, KUWO_CHART_LIMIT } from '../src/music/kuwo-charts.mjs';
import { resolveKuwoAnti, resolveKuwoAudio } from '../src/music/kuwo-fallback.mjs';
import { createLxPlayback } from '../src/music/lx-playback.mjs';

const chartHtml = (charts) => `<html><body><script>window.__NUXT__=${JSON.stringify({ data: [{ bang: charts }] })};</script></body></html>`;

test('酷我榜单解析：过滤无效条目、补齐 rid/types 与 https 封面', () => {
  const html = chartHtml([{
    id: 16, name: '酷我热歌榜',
    musicList: [
      { musicrid: 'MUSIC_123', name: '歌曲 A', artist: '歌手 A', album: '专辑', duration: 188, pic: '//img.kuwo.cn/a.jpg' },
      { musicrid: 'MUSIC_bad', name: '无效 id', artist: 'x', duration: 100 },
      { rid: 456, name: '', artist: 'x' },
      null,
    ],
  }, { id: '', name: '无编号', musicList: [{ rid: 1, name: 'x' }] }]);
  const charts = parseKuwoCharts(html);
  assert.equal(charts.length, 1);
  assert.deepEqual(charts[0].items.map((item) => [item.songmid, item.rid, item.name, item.img]), [['123', 123, '歌曲 A', 'https://img.kuwo.cn/a.jpg']]);
  assert.deepEqual(charts[0].items[0].types, [{ type: '128k' }, { type: '320k' }]);
  assert.throws(() => parseKuwoCharts('<html>no data</html>'), /格式异常/);
});

test('酷我首页解析：同时提取榜单、官方歌单入口与 Banner 歌单', () => {
  const payload = {
    data: [{
      bang: [
        { id: 16, name: '酷我热歌榜', musicList: [{ rid: 123, name: '榜单歌曲', artist: '歌手', duration: 188 }] },
      ],
      playlist: {
        list: [
          { id: 1082685104, name: '每日最新单曲推荐', total: 462, img: 'http://img2.kuwo.cn/list.jpg' },
          { id: 'bad', name: '无效歌单' },
          { id: 1082685104, name: '重复歌单' },
        ],
      },
      banners: [
        { newPicText: '官方|每日最新单曲推荐', url: 'https://www.kuwo.cn/playlist_detail/1082685104' },
        { newPicText: '综艺|声遇知己，乐赴相逢', url: 'https://www.kuwo.cn/playlist_detail/3707617078' },
        { newPicText: '广告', url: 'https://www.kuwo.cn/download' },
      ],
    }],
  };
  const html = `<html><script>window.__NUXT__=${JSON.stringify(payload)};</script></html>`;
  const home = parseKuwoHome(html);
  assert.deepEqual(home.charts.map((chart) => chart.id), ['16']);
  assert.deepEqual(home.playlists, [
    { id: '1082685104', name: '每日最新单曲推荐', total: 462, cover: 'https://img2.kuwo.cn/list.jpg' },
    { id: '3707617078', name: '综艺|声遇知己，乐赴相逢', total: 0, cover: '' },
  ]);
});

test('酷我榜单接口：取满 20 首、id 当 rid、interval 用整首时长并并发补封面', async () => {
  const musiclist = Array.from({ length: 30 }, (_, i) => ({
    id: String(5000 + i), name: `榜单歌曲${i + 1}`, artist: `歌手${i + 1}`, album: `专辑${i + 1}`, albumid: String(700 + i),
    duration: '45', song_duration: String(180 + i), formats: 'MP3128|MP3H',
  }));
  const calls = [];
  const fetchImpl = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href.startsWith('https://kbangserver.kuwo.cn/ksong.s?')) {
      assert.ok(href.includes('pn=0') && href.includes('rn=20') && href.includes('type=bang') && href.includes('data=content') && href.includes('id=16'));
      return new Response(JSON.stringify({ name: '酷我热歌榜', musiclist }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const m = /^http:\/\/artistpicserver\.kuwo\.cn\/pic\.web\?.*rid=(\d+)$/.exec(href);
    if (m) return new Response(`http://img.kuwo.cn/star/albumcover/${m[1]}.jpg`, { status: 200 });
    throw new Error('unexpected fetch: ' + href);
  };
  assert.equal(KUWO_CHART_LIMIT, 20);
  const chart = await fetchKuwoChart('16', { fetchImpl, timeoutMs: 3000 });
  assert.equal(chart.id, '16');
  assert.equal(chart.name, '酷我热歌榜');
  assert.equal(chart.items.length, 20);
  assert.deepEqual(chart.items.slice(0, 2).map((item) => [item.rid, item.songmid, item.interval, item.img]), [
    [5000, '5000', 180, 'http://img.kuwo.cn/star/albumcover/5000.jpg'],
    [5001, '5001', 181, 'http://img.kuwo.cn/star/albumcover/5001.jpg'],
  ]);
  assert.equal(chart.items[19].rid, 5019);
  assert.equal(calls.filter((u) => u.includes('artistpicserver')).length, 20);
  assert.equal(calls.filter((u) => u.includes('kbangserver')).length, 1);
  assert.equal(calls.length, 21);
  await assert.rejects(() => fetchKuwoChart('bad', { fetchImpl }), /榜单编号无效/);
  const plain = parseKuwoChart({ musiclist }, 20);
  assert.equal(plain.length, 20);
  assert.equal(plain[19].rid, 5019);
  // 首页 NUXT 条目只有完整 duration，不受接口字段影响
  const charts = parseKuwoCharts(chartHtml([{ id: 16, name: '酷我热歌榜', musicList: [{ rid: 123, name: '歌曲', artist: '歌手', duration: 188 }] }]));
  assert.equal(charts[0].items[0].interval, 188);
});

test('酷我歌单详情解析：提取歌单名、总数与首屏曲目', () => {
  const payload = {
    data: [{
      playListInfo: {
        id: 1082685104, name: '每日最新单曲推荐', total: 462,
        musicList: [
          { musicrid: 'MUSIC_9001', name: '歌曲 B', artist: '歌手 B', album: '专辑 B', duration: 210, pic: '//img.kuwo.cn/b.jpg', albumid: 9 },
          { rid: 9002, name: '歌曲 C', artist: '歌手 C', duration: 200 },
          { rid: 'bad', name: '无效歌曲' },
        ],
      },
    }],
  };
  const html = `<html><script>window.__NUXT__=${JSON.stringify(payload)};</script></html>`;
  const playlist = parseKuwoPlaylist(html, '1082685104');
  assert.equal(playlist.id, '1082685104');
  assert.equal(playlist.name, '每日最新单曲推荐');
  assert.equal(playlist.total, 462);
  assert.deepEqual(playlist.items.map((item) => [item.rid, item.name, item.img]), [[9001, '歌曲 B', 'https://img.kuwo.cn/b.jpg'], [9002, '歌曲 C', '']]);
  assert.throws(() => parseKuwoPlaylist('<html>no data</html>'), /格式异常/);
  assert.throws(() => parseKuwoPlaylist('<script>window.__NUXT__={data:[{}]}</script>'), /格式异常/);
});

test('recommend 协议：分类参数可选，结果必须包含合法 categories', () => {
  assert.deepEqual(parseRecommendInput(undefined), {});
  assert.deepEqual(parseRecommendInput(null), {});
  assert.deepEqual(parseRecommendInput({}), {});
  assert.deepEqual(parseRecommendInput({ category: '16' }), { category: '16' });
  assert.deepEqual(parseRecommendInput({ category: '' }), {});
  assert.throws(() => parseRecommendInput({ category: 'x'.repeat(33) }), /推荐分类/);
  const track = {
    id: 'kw:123', title: '歌曲 A', artist: '歌手 A', album: '', cover: '', duration: 188,
    provider: 'kw', sourceId: 'kw-test', raw: { rid: 123 }, lxQualitys: ['128k'],
  };
  const result = parseRecommendResult({
    tracks: [track], page: 1, hasMore: false, keyword: '', sourceId: 'kw-test', provider: 'kw',
    category: '16', categories: [{ id: '16', name: '酷我热歌榜' }],
  });
  assert.deepEqual(result.categories, [{ id: '16', name: '酷我热歌榜' }]);
  assert.equal(result.category, '16');
  assert.equal(result.tracks[0].id, 'kw:123');
  assert.throws(() => parseRecommendResult({ ...result, categories: undefined }), /推荐分类无效/);
  assert.throws(() => parseRecommendResult({ ...result, categories: [{ id: '', name: '空' }] }), /分类编号/);
});

test('酷我 anti 回退：用 Range GET 校验，仅接受完整长度且类型为音频的地址，拒绝占位文件', async () => {
  const audioUrl = 'https://audiopath.kuwo.cn/complete.mp3';
  const makeFetch = ({ total = 3339697, type = 'audio/mpeg', status = 206, ranged = true } = {}) => async (url, options = {}) => {
    if (String(url).startsWith('https://antiserver.kuwo.cn/anti.s')) return new Response(audioUrl, { status: 200, headers: { 'content-type': 'text/plain' } });
    assert.equal(String(url), audioUrl);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Range, 'bytes=0-1023');
    return new Response(null, {
      status,
      headers: {
        'content-type': type,
        ...(ranged ? { 'content-range': `bytes 0-1023/${total}` } : { 'content-length': String(total) }),
      },
    });
  };
  const ok = await resolveKuwoAnti({ fetchImpl: makeFetch(), raw: { rid: 686208130 }, duration: 208 });
  assert.equal(ok, audioUrl);
  const okFull = await resolveKuwoAnti({ fetchImpl: makeFetch({ status: 200, ranged: false }), raw: { rid: 686208130 }, duration: 208 });
  assert.equal(okFull, audioUrl);
  const placeholder = await resolveKuwoAnti({ fetchImpl: makeFetch({ total: 181521 }), raw: { rid: 686208130 }, duration: 208 });
  assert.equal(placeholder, null);
  const html = await resolveKuwoAnti({ fetchImpl: makeFetch({ type: 'text/html' }), raw: { rid: 686208130 }, duration: 208 });
  assert.equal(html, null);
  const badStatus = await resolveKuwoAnti({ fetchImpl: makeFetch({ status: 404 }), raw: { rid: 686208130 }, duration: 208 });
  assert.equal(badStatus, null);
  assert.equal(await resolveKuwoAnti({ fetchImpl: makeFetch(), raw: {}, duration: 208 }), null);
});

test('酷我 nmobi 兜底：脚本 HEAD 被 416 误拒后，仍能拿 320k 完整流', async () => {
  const audioUrl = 'http://car-lv.kuwo.cn/token/resource/30106/trackmedia/M800004by7910xWpSo.mp3?bitrate$320&format$mp3';
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    calls.push([target, options.method]);
    if (target.includes('nmobi.kuwo.cn')) {
      assert.equal(options.method, 'GET');
      return new Response(JSON.stringify({ code: 200, data: { bitrate: 320, duration: 208, url: audioUrl } }), { status: 200 });
    }
    assert.equal(target, audioUrl);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Range, 'bytes=0-1023');
    return new Response(new Uint8Array([0x49, 0x44, 0x33]), {
      status: 206,
      headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-1023/8326990' },
    });
  };
  const got = await resolveKuwoAudio({ fetchImpl, raw: { rid: 676158501 }, duration: 208 });
  assert.deepEqual(got, { url: audioUrl, quality: '320k' });
  assert.equal(calls.filter(([target]) => target.includes('nmobi.kuwo.cn')).length, 1);
});

test('酷我 nmobi 只返回试听时，自动落到 anti 128k 完整流', async () => {
  const audioUrl = 'https://audiopath.kuwo.cn/full.mp3';
  let nmobiCalls = 0;
  const fetchImpl = async (url) => {
    const target = String(url);
    if (target.includes('nmobi.kuwo.cn')) {
      nmobiCalls += 1;
      return new Response(JSON.stringify({ code: 200, data: { bitrate: 1, duration: 5, url: 'http://car-lv.kuwo.cn/preview.mp3' } }), { status: 200 });
    }
    if (target.startsWith('https://antiserver.kuwo.cn/anti.s')) return new Response(audioUrl, { status: 200 });
    assert.equal(target, audioUrl);
    return new Response(null, { status: 206, headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-1023/3600000' } });
  };
  const got = await resolveKuwoAudio({ fetchImpl, raw: { rid: 686208130 }, duration: 208 });
  assert.deepEqual(got, { url: audioUrl, quality: '128k' });
  assert.equal(nmobiCalls, 2);
});

test('酷我试听兜底：脚本失败时改用兜底完整流并按返回音质缓存 320k', async () => {
  let invokes = 0;
  let fallbackCalls = 0;
  const manager = {
    async ensure() {},
    async invoke() { invokes += 1; throw new Error('只返回试听地址'); },
  };
  const playback = createLxPlayback({
    manager, fetchImpl: async () => new Response(''), timeoutMs: 3000, now: () => 1000, streamTtlMs: 3600_000,
    kwFallback: async ({ raw, duration }) => {
      fallbackCalls += 1;
      assert.equal(raw.rid, 686208130);
      assert.equal(duration, 208);
      return { url: 'https://audiopath.kuwo.cn/complete.mp3', quality: '320k' };
    },
  });
  const config = { id: 'kw-test', providers: [{ id: 'kw' }], qualitys: ['128k', '320k'], providerQualitys: { kw: ['128k', '320k'] } };
  const track = {
    id: 'kw:686208130', provider: 'kw', title: '天菩萨', artist: '郭野大叔', duration: 208,
    raw: { rid: 686208130, songmid: '686208130', types: [{ type: '128k' }, { type: '320k' }] },
  };
  const first = await playback.resolve(config, track, '320k', { refresh: false, allowToggleSource: false });
  assert.equal(first.cached, false);
  assert.equal(first.entry.provider, 'kw');
  assert.equal(first.entry.quality, '320k');
  assert.equal(first.entry.url, 'https://audiopath.kuwo.cn/complete.mp3');
  assert.equal(invokes, 1);
  assert.equal(fallbackCalls, 1);
  const second = await playback.resolve(config, track, '320k', { refresh: false, allowToggleSource: false });
  assert.equal(second.cached, true);
  assert.equal(second.entry.url, 'https://audiopath.kuwo.cn/complete.mp3');
  assert.equal(invokes, 1);
  assert.equal(fallbackCalls, 1);
});
