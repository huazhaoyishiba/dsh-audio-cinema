// 音频上游直连兜底：部分 Windows 代理/TUN 环境会对音乐 CDN 域名的 GET 直接重置连接
// （HEAD 却能通过），但解析到的其它边缘节点 IP 可以正常下载。主链路失败时用 DoH 取真实
// A 记录，按 IP 直连并保留原 Host/SNI、Range 等请求头重试。
import http from 'node:http';
import https from 'node:https';
import { isIPv4 } from 'node:net';
import { Readable } from 'node:stream';

const DOH_TIMEOUT_MS = 3000;
const ATTEMPT_TIMEOUT_MS = 5000;
const FALLBACK_BUDGET_MS = 15000;
const MAX_REDIRECTS = 5;

const DOH_PROVIDERS = [
  'https://dns.google/resolve?name={host}&type=A',
  'https://dns.alidns.com/resolve?name={host}&type=A',
  'https://doh.pub/dns-query?name={host}&type=A',
  'https://cloudflare-dns.com/dns-query?name={host}&type=A',
];

/** 并发查询多个 DoH 服务，按服务顺序汇总去重后的 IPv4 地址。 */
export async function resolveAudioIPs(hostname, { dohFetch = globalThis.fetch, timeoutMs = DOH_TIMEOUT_MS, signal } = {}) {
  if (isIPv4(hostname)) return [hostname];
  if (typeof dohFetch !== 'function') return [];
  const tasks = DOH_PROVIDERS.map(async (template) => {
    const url = template.replace('{host}', encodeURIComponent(hostname));
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await dohFetch(url, { headers: { Accept: 'application/dns-json' }, signal: combined });
    if (!response?.ok) throw new Error(`DoH HTTP ${response?.status}`);
    const data = await response.json();
    return (Array.isArray(data?.Answer) ? data.Answer : [])
      .filter((answer) => answer?.type === 1 && typeof answer?.data === 'string')
      .map((answer) => answer.data);
  });
  const settled = await Promise.allSettled(tasks);
  const out = [];
  const seen = new Set();
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const ip of result.value) {
      if (!isIPv4(ip) || seen.has(ip)) continue;
      seen.add(ip);
      out.push(ip);
    }
  }
  return out;
}

/** 向指定 IP 发起一次请求（Host 头与 TLS SNI 保持为原域名）。 */
function requestViaIp(target, ip, { method, headers, signal, timeoutMs }) {
  const secure = target.protocol === 'https:';
  const transport = secure ? https : http;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('请求已取消'));
      return;
    }
    const controller = new AbortController();
    let settled = false;
    const timer = setTimeout(() => controller.abort(new Error('直连上游超时')), timeoutMs);
    const onAbort = () => controller.abort(signal?.reason ?? new Error('请求已取消'));
    signal?.addEventListener('abort', onAbort, { once: true });
    const release = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const outHeaders = {};
    for (const [key, value] of Object.entries(headers ?? {})) {
      if (key.toLowerCase() === 'host' || value === undefined || value === null) continue;
      outHeaders[key] = String(value);
    }
    outHeaders.Host = target.host;

    const options = {
      host: ip,
      family: 4,
      port: target.port || (secure ? 443 : 80),
      method,
      path: `${target.pathname}${target.search}`,
      headers: outHeaders,
      signal: controller.signal,
    };
    if (secure) options.servername = target.hostname;

    let req;
    try {
      req = transport.request(options, (res) => {
        settled = true;
        clearTimeout(timer);
        res.once('close', release);
        resolve(res);
      });
    } catch (error) {
      release();
      reject(error);
      return;
    }
    req.once('error', (error) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (!settled) reject(error);
    });
    req.end();
  });
}

/**
 * 直连兜底版 fetch：仅用于下载音频流，返回标准 Response。
 * 先解析真实 IP，再逐个尝试；支持跟随重定向、Range 透传与取消信号。
 */
export async function directAudioFetch(input, {
  method = 'GET',
  headers = {},
  signal,
  redirect = 'follow',
  maxRedirects = MAX_REDIRECTS,
  lookupIPs = resolveAudioIPs,
  timeoutMs = FALLBACK_BUDGET_MS,
  attemptTimeoutMs = ATTEMPT_TIMEOUT_MS,
} = {}) {
  const startedAt = Date.now();
  let target;
  try {
    target = new URL(input);
  } catch {
    throw new TypeError('音频上游地址不是合法 URL');
  }
  const upperMethod = String(method).toUpperCase();

  for (let hop = 0; ; hop += 1) {
    if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error(`不支持的协议：${target.protocol}`);
    const ips = await lookupIPs(target.hostname, { signal });
    if (!Array.isArray(ips) || ips.length === 0) throw new Error(`无法解析 ${target.hostname} 的真实地址`);

    let response = null;
    let lastError = null;
    for (const ip of ips) {
      if (signal?.aborted) throw signal.reason ?? new Error('请求已取消');
      const remaining = timeoutMs - (Date.now() - startedAt);
      if (remaining <= 0) break;
      if (!isIPv4(ip)) continue;
      try {
        response = await requestViaIp(target, ip, {
          method: upperMethod,
          headers,
          signal,
          timeoutMs: Math.min(attemptTimeoutMs, remaining),
        });
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!response) throw lastError ?? new Error('直连上游超时');

    const status = response.statusCode ?? 502;
    const location = response.headers.location;
    if (redirect === 'follow' && [301, 302, 303, 307, 308].includes(status) && typeof location === 'string' && location) {
      response.resume();
      if (hop >= maxRedirects) throw new Error('上游重定向次数过多');
      target = new URL(location, target);
      continue;
    }
    if (upperMethod === 'HEAD' || status === 204 || status === 304) {
      response.resume();
      return new Response(null, { status, headers: response.headers });
    }
    return new Response(Readable.toWeb(response), { status, headers: response.headers });
  }
}
