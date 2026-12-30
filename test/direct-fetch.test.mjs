import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { resolveAudioIPs, directAudioFetch } from '../src/direct-fetch.mjs';

function listen(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

test('直连兜底：并发查询多个 DoH 并去重 IPv4 地址', async () => {
  const seen = [];
  const dohFetch = async (url) => {
    seen.push(String(url));
    if (String(url).startsWith('https://dns.google')) {
      return Response.json({ Answer: [{ type: 1, data: '155.102.209.204' }, { type: 1, data: '155.102.209.204' }, { type: 28, data: '::1' }] });
    }
    if (String(url).startsWith('https://dns.alidns.com')) return new Response('bad', { status: 500 });
    if (String(url).startsWith('https://doh.pub')) throw new Error('timeout');
    return Response.json({ Answer: [{ type: 5, data: 'cname' }, { type: 1, data: '58.215.209.61' }, { type: 1, data: 'not-an-ip' }] });
  };
  const ips = await resolveAudioIPs('m701.music.126.net', { dohFetch });
  assert.deepEqual(ips, ['155.102.209.204', '58.215.209.61']);
  assert.equal(seen.length, 4);
  assert.ok(seen.every((url) => url.includes('m701.music.126.net')));

  // 本身就是 IPv4 时无需查询。
  assert.deepEqual(await resolveAudioIPs('155.102.209.204', { dohFetch: async () => { throw new Error('should not call'); } }), ['155.102.209.204']);
  // 所有 DoH 都失败时返回空列表。
  assert.deepEqual(await resolveAudioIPs('cdn.test', { dohFetch: async () => { throw new Error('offline'); } }), []);
});

test('直连兜底：按 IP 连接并保留原 Host、Range 与用户代理', async () => {
  const requests = [];
  const { server, port } = await listen((req, res) => {
    requests.push({ url: req.url, host: req.headers.host, range: req.headers.range, ua: req.headers['user-agent'] });
    res.writeHead(206, { 'Content-Type': 'audio/mpeg', 'Content-Length': '4', 'Content-Range': 'bytes 0-3/100' });
    res.end(Buffer.from([1, 2, 3, 4]));
  });
  try {
    const lookupIPs = async (host) => {
      assert.equal(host, 'cdn.test');
      return ['127.0.0.1'];
    };
    const response = await directAudioFetch(`http://cdn.test:${port}/a/b.mp3?x=1`, {
      headers: { Range: 'bytes=0-3', 'User-Agent': 'TestUA' },
      lookupIPs,
    });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    assert.equal(response.headers.get('content-range'), 'bytes 0-3/100');
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3, 4]);
    assert.deepEqual(requests, [{ url: '/a/b.mp3?x=1', host: `cdn.test:${port}`, range: 'bytes=0-3', ua: 'TestUA' }]);
  } finally {
    await close(server);
  }
});

test('直连兜底：跟随跨主机重定向', async () => {
  const second = await listen((req, res) => {
    assert.equal(req.headers.host, `cdn2.test:${port2}`);
    res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
    res.end('hello');
  });
  const port2 = second.port;
  const first = await listen((req, res) => {
    res.writeHead(302, { Location: `http://cdn2.test:${port2}/final.mp3` });
    res.end();
  });
  try {
    const response = await directAudioFetch(`http://cdn.test:${first.port}/start`, {
      lookupIPs: async () => ['127.0.0.1'],
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'hello');
  } finally {
    await close(first.server);
    await close(second.server);
  }
});

test('直连兜底：解析不到真实地址时明确失败', async () => {
  await assert.rejects(directAudioFetch('http://cdn.test/a.mp3', { lookupIPs: async () => [] }), /无法解析/);
});
