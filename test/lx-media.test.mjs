import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { createCinema } from '../src/engine.mjs';
import { parseLyricResult } from '../src/protocol.mjs';
import { fetchKwPic, fetchLxCover, fetchLxLyric, decodeKwLyric, decodeKgLyric, decodeKgLrc } from '../src/music/lx-media.mjs';

const KW_KEY = Buffer.from('yeelion');
const KG_XOR_KEY = Buffer.from([0x40, 0x47, 0x61, 0x77, 0x5e, 0x32, 0x74, 0x47, 0x51, 0x36, 0x31, 0x2d, 0xce, 0xd2, 0x6e, 0x69]);

function kwCompressed(text, encrypted = false) {
  let body = Buffer.from(encrypted ? Buffer.from(text).map((byte, index) => byte ^ KW_KEY[index % KW_KEY.length]).toString('base64') : text);
  return Buffer.concat([Buffer.from('TP=content\r\nlrcx=0\r\n\r\n'), deflateSync(body)]);
}

function kgKrc(text) {
  const compressed = deflateSync(Buffer.from(text));
  const body = Buffer.concat([Buffer.from([1, 2, 3, 4]), compressed]);
  for (let i = 4; i < body.length; i += 1) body[i] ^= KG_XOR_KEY[(i - 4) % KG_XOR_KEY.length];
  return body.toString('base64');
}

test('酷我歌词：解压明文与自动识别服务端强制加密的响应', () => {
  const plain = '[ti:青丝]\n[00:01.00]<0,300,0>你<300,400,0>好\n[00:02.50]世界';
  assert.equal(decodeKwLyric(kwCompressed(plain)), '[ti:青丝]\n[00:01.00]你好\n[00:02.50]世界');
  assert.equal(decodeKwLyric(kwCompressed(plain, true)), '[ti:青丝]\n[00:01.00]你好\n[00:02.50]世界');
  assert.equal(decodeKwLyric(Buffer.from('[00:03.00]纯文本 &amp; 歌词')), '[00:03.00]纯文本 & 歌词');
  assert.throws(() => decodeKwLyric(Buffer.from('TP=content\r\n\r\nbroken')), /解压失败/);
});

test('酷狗歌词：KRC 去字级时间标签并转换时间，LRC 解 base64', () => {
  const krc = '[id:$abc]\n[language:abc=]\n[ti:青丝]\n[1000,1500]<0,500,0>你<500,500,0>好 &amp; 世界\n[2500,1000]<0,1000,0>再见\n';
  assert.equal(decodeKgLyric(kgKrc(krc)), '[ti:青丝]\n[00:01.000]你好 & 世界\n[00:02.500]再见');
  assert.equal(decodeKgLrc(Buffer.from('[00:01.00]第一句').toString('base64')), '[00:01.00]第一句');
});

test('封面适配：酷我文本接口、酷狗 union_cover、QQ 专辑、网易与咪咕字段', async () => {
  let requested = '';
  const fetchImpl = async (url) => {
    requested = String(url);
    return new Response('http://img.test/kw.jpg\n', { status: 200 });
  };
  assert.equal(await fetchKwPic('MUSIC_123', { fetchImpl, timeoutMs: 2000 }), 'http://img.test/kw.jpg');
  assert.match(requested, /artistpicserver\.kuwo\.cn\/pic\.web/);
  assert.equal(await fetchKwPic('not-a-number'), '');
  assert.equal(await fetchLxCover('kg', { trans_param: { union_cover: '//img.test/{size}.jpg' } }), 'https://img.test/400.jpg');
  assert.equal(await fetchLxCover('tx', { albummid: 'abc' }), 'https://y.gtimg.cn/music/photo_new/T002R500x500M000abc.jpg');
  assert.equal(await fetchLxCover('wy', { al: { picUrl: 'https://img.test/wy.jpg' } }), 'https://img.test/wy.jpg');
  assert.equal(await fetchLxCover('mg', { img3: 'https://img.test/mg.jpg' }), 'https://img.test/mg.jpg');
  assert.equal(await fetchLxCover('kw', { img: 'javascript:alert(1)' }), '');
});

test('歌词请求：酷我加密响应、酷狗搜索与 KRC 下载、QQ 实体解码', async () => {
  const seen = [];
  const krc = kgKrc('[ti:青丝]\n[1000,1000]<0,500,0>第一句\n[2000,1000]<0,500,0>第二句');
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    seen.push({ url: target, options });
    if (target.includes('mlyric.kuwo.cn')) return new Response(kwCompressed('[00:01.00]酷我 &amp; 歌词', true), { status: 200 });
    if (target.includes('lyrics.kugou.com/search')) return new Response(JSON.stringify({ candidates: [{ id: 'c1', accesskey: 'a1', krctype: 1, contenttype: 0 }] }), { status: 200 });
    if (target.includes('lyrics.kugou.com/download')) return new Response(JSON.stringify({ status: 200, fmt: 'krc', content: krc }), { status: 200 });
    if (target.includes('fcg_query_lyric_new.fcg')) return new Response(JSON.stringify({ code: 0, lyric: '[00:01.00]QQ &amp; 歌词' }), { status: 200 });
    if (target.startsWith('https://migu.test/plain')) return new Response('没有时间轴的纯文本', { status: 200 });
    throw new Error(`unexpected ${target}`);
  };
  assert.equal(await fetchLxLyric('kw', { songmid: 'MUSIC_321' }, { fetchImpl, timeoutMs: 3000 }), '[00:01.00]酷我 & 歌词');
  assert.equal(await fetchLxLyric('kg', { hash: 'HASH1', name: '青丝', singer: '时光胶囊', _interval: '269' }, { fetchImpl, timeoutMs: 3000 }), '[ti:青丝]\n[00:01.000]第一句\n[00:02.000]第二句');
  const kgSearch = seen.find((item) => item.url.includes('lyrics.kugou.com/search'));
  assert.equal(new URL(kgSearch.url).searchParams.get('timelength'), '269000');
  assert.equal(await fetchLxLyric('tx', { songmid: 'MID1' }, { fetchImpl, timeoutMs: 3000 }), '[00:01.00]QQ & 歌词');
  await assert.rejects(() => fetchLxLyric('mg', { lrcUrl: 'https://migu.test/plain' }, { fetchImpl, timeoutMs: 3000 }), /带时间轴/);
  await assert.rejects(() => fetchLxLyric('bad', { songmid: '1' }, { fetchImpl }), /暂不支持/);
});

test('引擎：LX 历史曲目实时补封面与歌词，缺失图片可单独补写历史与收藏', async (t) => {
  const library = { id: 'kw:321', title: '青丝', artist: '时光胶囊', provider: 'kw', sourceId: 'lx-test', cover: '', raw: { songmid: '321' }, duration: 269 };
  const store = { value: {
    schemaVersion: 1,
        sources: [{ config: { id: 'lx-test', name: '测试 LX', kind: 'lx', providers: [{ id: 'kw', name: '蜗牛音乐' }], qualitys: ['128k'] }, origin: { type: 'script' } }],
    activeSourceId: 'lx-test',
    settings: { quality: '128k', volume: 0.8, playMode: 'list' },
    favorites: [library],
    history: [library],
  } };
  const calls = [];
  const fetchImpl = async (url) => {
    const target = String(url);
    calls.push(target);
    if (target.includes('artistpicserver.kuwo.cn')) return new Response('https://img.test/cover.jpg', { status: 200 });
    if (target.includes('mlyric.kuwo.cn')) return new Response(kwCompressed('[00:01.00]第一句', true), { status: 200 });
    throw new Error(`unexpected ${target}`);
  };
  const engine = createCinema({ load: async () => store.value, save: async (next) => { store.value = next; }, fetchImpl, timeoutMs: 3000 });
  t.after(() => engine.dispose());
  const result = await engine.lyric({ track: library });
  assert.equal(result.lyric, '[00:01.00]第一句');
  assert.equal(result.cover, 'https://img.test/cover.jpg');
  assert.equal(calls.filter((url) => url.includes('artistpicserver')).length, 1);
  assert.equal(calls.filter((url) => url.includes('mlyric')).length, 1);

  const snap = await engine.dispatch({ type: 'track.cover', track: { ...library, cover: result.cover } });
  assert.equal(snap.history[0].cover, 'https://img.test/cover.jpg');
  assert.equal(snap.favorites[0].cover, 'https://img.test/cover.jpg');
  assert.equal(store.value.history[0].cover, 'https://img.test/cover.jpg');
  assert.equal(store.value.favorites[0].cover, 'https://img.test/cover.jpg');

  const parsed = parseLyricResult({ lyric: 'x', cover: 'https://img.test/c.jpg', error: '' });
  assert.deepEqual(parsed, { lyric: 'x', cover: 'https://img.test/c.jpg' });
  assert.equal(parseLyricResult({ lyric: null, cover: 'javascript:alert(1)' }).cover, undefined);
});
