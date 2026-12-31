import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchKuwoPlaylists } from '../src/music/kuwo-charts.mjs';
import { resolveKuwoAnti, resolveKuwoAudio } from '../src/music/kuwo-fallback.mjs';
import { createLxPlayback } from '../src/music/lx-playback.mjs';

test('酷我分类歌单分页：页码 1 映射上游 pn=0，返回总数与 hasMore', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    const params = new URL(url).searchParams;
    seen.push({ id: params.get('id'), pn: params.get('pn'), rn: params.get('rn') });
    const page = Number(params.get('pn'));
    const total = 90;
    const start = page * 80;
    const count = Math.max(0, Math.min(80, total - start));
    const data = Array.from({ length: count }, (_, index) => ({
      id: String(7000 - start - index), name: `歌单${start + index}`, uname: '用户', total: '10', listencnt: '100', img: '',
    }));
    return Response.json({ data: { total, data } });
  };
  const first = await fetchKuwoPlaylists({ id: '366', page: 1 }, { fetchImpl, timeoutMs: 1000 });
  assert.deepEqual(seen[0], { id: '366', pn: '0', rn: '80' });
  assert.equal(first.page, 1);
  assert.equal(first.total, 90);
  assert.equal(first.items.length, 80);
  assert.equal(first.hasMore, true);
  const second = await fetchKuwoPlaylists({ id: '366', page: 2 }, { fetchImpl, timeoutMs: 1000 });
  assert.deepEqual(seen[1], { id: '366', pn: '1', rn: '80' });
  assert.equal(second.page, 2);
  assert.equal(second.items.length, 10);
  assert.equal(second.hasMore, false);
  assert.equal(second.total, 90);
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
