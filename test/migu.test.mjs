import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMiguAudio } from '../src/music/migu-fallback.mjs';
import { createLxPlayback } from '../src/music/lx-playback.mjs';

const RAW = { copyrightId: '6005666VXDE', contentId: '600929000007304641' };
const AUDIO = 'https://freetyst.nf.migu.cn/public/complete.mp3';

test('咪咕直连：官方试听 302 的 Location 作为音频地址并透传 Range 校验', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).startsWith('https://app.pd.nf.migu.cn/MIGUM2.0/v1.0/content/sub/listenSong.do')) {
      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get('copyrightId'), RAW.copyrightId);
      assert.equal(parsed.searchParams.get('contentId'), RAW.contentId);
      assert.equal(parsed.searchParams.get('toneFlag'), 'PQ');
      assert.equal(parsed.searchParams.get('channel'), '014000D');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.headers.channel, '014000D');
      return new Response(null, { status: 302, headers: { location: AUDIO.replace('https:', 'http:') } });
    }
    assert.equal(url, AUDIO);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Range, 'bytes=0-1023');
    return new Response(null, { status: 206, headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-1023/3345556' } });
  };
  const got = await resolveMiguAudio({ fetchImpl, raw: RAW, duration: 209 });
  assert.deepEqual(got, { url: AUDIO, quality: '128k' });
  assert.equal(calls.length, 2);
});

test('咪咕直连：缺少双段 ID、接口不重定向、占位短音频和错误类型均返回 null', async () => {
  let calls = 0;
  const counting = async () => { calls += 1; return new Response(''); };
  assert.equal(await resolveMiguAudio({ fetchImpl: counting, raw: { copyrightId: RAW.copyrightId } }), null);
  assert.equal(await resolveMiguAudio({ fetchImpl: counting, raw: { contentId: RAW.contentId } }), null);
  assert.equal(await resolveMiguAudio({ fetchImpl: counting, raw: { copyrightId: 'bad id', contentId: RAW.contentId } }), null);
  assert.equal(calls, 0);

  const noRedirect = async (url) => {
    if (String(url).includes('listenSong.do')) return new Response('{"code":"200000","info":"暂不提供试听地址"}', { status: 200 });
    throw new Error('不应请求音频');
  };
  assert.equal(await resolveMiguAudio({ fetchImpl: noRedirect, raw: RAW, duration: 209 }), null);

  for (const [status, headers] of [
    [206, { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-1023/128000' }],
    [400, { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-1023/3345556' }],
    [206, { 'content-type': 'text/html', 'content-range': 'bytes 0-1023/3345556' }],
  ]) {
    const fetchImpl = async (url) => {
      if (String(url).includes('listenSong.do')) return new Response(null, { status: 302, headers: { location: AUDIO } });
      return new Response(null, { status, headers });
    };
    assert.equal(await resolveMiguAudio({ fetchImpl, raw: RAW, duration: 209 }), null);
  }
});

test('咪咕兜底：脚本线路失效时改用官方试听并缓存 128k', async () => {
  let invokes = 0;
  let fallbackCalls = 0;
  const manager = {
    async ensure() {},
    async invoke(payload) { invokes += 1; throw new Error('蜜糖音乐 HTTP 404'); },
  };
  const playback = createLxPlayback({
    manager, fetchImpl: async () => new Response(''), timeoutMs: 3000, now: () => 1000, streamTtlMs: 3600_000,
    mgFallback: async ({ raw, duration }) => {
      fallbackCalls += 1;
      assert.equal(raw.copyrightId, RAW.copyrightId);
      assert.equal(raw.contentId, RAW.contentId);
      assert.equal(duration, 209);
      return { url: AUDIO, quality: '128k' };
    },
  });
  const config = { id: 'mg-test', providers: [{ id: 'mg' }], qualitys: ['128k'], providerQualitys: { mg: ['128k'] } };
  const track = {
    id: `mg:1141552790:${RAW.copyrightId}`, provider: 'mg', title: '伞', artist: '江辰', duration: 209,
    raw: { ...RAW, songId: '1141552790', types: [{ type: '128k' }] },
  };
  const first = await playback.resolve(config, track, '128k', { refresh: false, allowToggleSource: false });
  assert.equal(first.cached, false);
  assert.equal(first.entry.provider, 'mg');
  assert.equal(first.entry.quality, '128k');
  assert.equal(first.entry.url, AUDIO);
  assert.equal(invokes, 1);
  assert.equal(fallbackCalls, 1);
  const second = await playback.resolve(config, track, '128k', { refresh: false, allowToggleSource: false });
  assert.equal(second.cached, true);
  assert.equal(second.entry.url, AUDIO);
  assert.equal(invokes, 1);
  assert.equal(fallbackCalls, 1);
});
