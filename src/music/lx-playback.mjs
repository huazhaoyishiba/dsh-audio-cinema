// 参考 lx-music-desktop 2.x 的 findMusic、getMusicUrl 和 handleGetOnlineMusicUrl。
// 在服务端完成同曲匹配和换源，带签名的媒体地址只短暂保留在内存中。
import { QUALITYS } from '../protocol.mjs';
import { UpstreamError } from '../upstream.mjs';
import { LX_PROVIDER_NAMES } from './lx-runtime.mjs';
import { searchLx, lxItemToTrack } from './lx-sdk.mjs';
import { resolveKuwoAudio } from './kuwo-fallback.mjs';
import { resolveMiguAudio } from './migu-fallback.mjs';

export function pickQuality(requested, available) {
  const wanted = QUALITYS.indexOf(requested);
  if (wanted < 0) return available[0];
  const distance = quality => Math.abs(QUALITYS.indexOf(quality) - wanted);
  return available.reduce((best, item) => distance(item) < distance(best) ? item : best, available[0]);
}

function qualityFor(config, track, requested, alternate) {
  const supported = config.providerQualitys?.[track.provider] ?? config.qualitys;
  const types = track.raw?.types;
  const common = Array.isArray(types) ? supported.filter(q => types.some(item => item?.type === q)) : [];
  if (alternate && !common.length) return null;
  return pickQuality(requested, common.length ? common : supported);
}

const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const artists = value => String(value ?? '').split(/[、&;；/,，|]/).map(normalize).filter(Boolean).sort();
const variants = ['live', '现场', '伴奏', '纯音乐', 'instrumental', 'remix', '混音', 'dj', 'cover', '翻唱', '加速', '慢速', '抖音', '串烧', '原唱', '合唱', '剪辑', '版'];

export function matchScore(original, candidate) {
  const delta = original.duration && candidate.duration ? Math.abs(original.duration - candidate.duration) : null;
  if (delta !== null && delta > 5) return -1;
  const title = normalize(original.title);
  const name = normalize(candidate.title);
  if (!title || !name || (!name.includes(title) && !title.includes(name))) return -1;
  if (variants.some(tag => title.includes(tag) !== name.includes(tag))) return -1;
  const singers = artists(original.artist);
  const others = artists(candidate.artist);
  const sameSingers = singers.length && singers.join('|') === others.join('|');
  const sameAlbum = original.album && normalize(original.album) === normalize(candidate.album);
  if (singers.length && !singers.some(s => others.includes(s))) return -1;
  if (!singers.length && !sameAlbum && delta !== 0) return -1;
  if (title !== name && !sameSingers && !sameAlbum) return -1;
  return (title === name ? 40 : 0) + (sameSingers ? 20 : 0) + (delta === 0 ? 10 : 0)
    + (sameAlbum ? 6 : 0) + (delta === null ? 0 : 5 - delta);
}

const keyOf = (config, track, quality) => JSON.stringify([config.id, track.provider, track.id, quality]);
const limited = err => err.status === 429 || /too many requests|请求过于频繁|请求频繁|限流|HTTP 429/i.test(err.message);

export function createLxPlayback({ manager, fetchImpl, timeoutMs, now, streamTtlMs, kwFallback = undefined, mgFallback = undefined }) {
  const cache = new Map();
  const pending = new Map();
  const ttl = Math.min(streamTtlMs, 6 * 3600_000);
  // 酷我脚本用 HEAD 校验，部分完整音轨（car-lv）HEAD 返回 416 会被误判失败；真实网络下由兜底直接用 nmobi/anti + Range GET 取完整流。
  const kuwoFallback = kwFallback === undefined ? (fetchImpl === globalThis.fetch ? resolveKuwoAudio : null) : kwFallback;
  // 外部落雪脚本的咪咕线路依赖第三方解析服务，可能整条失效；真实网络下由官方试听接口兜底。
  const miguFallback = mgFallback === undefined ? (fetchImpl === globalThis.fetch ? resolveMiguAudio : null) : mgFallback;

  function invalidate(entry) {
    if (!entry) return;
    for (const [key, value] of cache) if (value === entry) cache.delete(key);
  }

  function remember(key, entry) {
    cache.delete(key);
    cache.set(key, entry);
    if (cache.size > 512) cache.delete(cache.keys().next().value);
  }

  async function matches(config, track, requested, remaining) {
    const alternate = config.providers.filter(p => p.id !== track.provider);
    const signal = AbortSignal.timeout(Math.min(timeoutMs, 15000, Math.max(1, remaining)));
    const keyword = [track.title, track.artist].filter(Boolean).join(' ');
    const results = await Promise.allSettled(alternate.map(async ({ id }) => {
      const { list } = await searchLx(id, { keyword, limit: 25, fetchImpl, timeoutMs, signal, covers: false });
      const candidates = [];
      for (const item of list) {
        const other = lxItemToTrack(id, item, config.id);
        if (!other) continue;
        const score = matchScore(track, other);
        const quality = qualityFor(config, other, requested, true);
        if (score >= 0 && quality) candidates.push({ track: other, quality, score });
      }
      return candidates.sort((a, b) => b.score - a.score)[0];
    }));
    return results.filter(r => r.status === 'fulfilled' && r.value).map(r => r.value).sort((a, b) => b.score - a.score);
  }

  async function resolve(config, track, requested, { refresh, allowToggleSource }) {
    if (!track.raw || !Object.keys(track.raw).length) throw new UpstreamError('歌曲缺少音源脚本所需的附加信息，请重新搜索后再播放');
    const quality = qualityFor(config, track, requested, false);
    const key = keyOf(config, track, requested);
    if (refresh) invalidate(cache.get(key));
    const hit = cache.get(key);
    if (hit?.expiresAt > now() && (allowToggleSource || hit.provider === track.provider)) return { entry: hit, cached: true };
    const jobKey = JSON.stringify([key, allowToggleSource]);
    if (pending.has(jobKey)) return pending.get(jobKey);

    const job = (async () => {
      await manager.ensure(config);
      const failures = [];
      const deadline = now() + Math.max(30000, timeoutMs);
      async function attempt(candidate, type) {
        if (pending.get(jobKey) !== job) throw new UpstreamError('音源已更新，请重新播放');
        const candidateKey = keyOf(config, candidate, type);
        const saved = cache.get(candidateKey);
        if (!refresh && saved?.expiresAt > now() && saved.provider === candidate.provider) {
          remember(key, saved);
          return { entry: saved, cached: true };
        }
        const provider = candidate.provider;
        const remaining = deadline - now();
        if (remaining <= 0) throw new UpstreamError('播放地址解析超时');
        try {
          const media = await manager.invoke(config.id, {
            source: provider, action: 'musicUrl', info: { type, musicInfo: candidate.raw },
          }, remaining);
          if (typeof media !== 'string' || !/^https?:\/\//i.test(media) || !URL.canParse(media)) {
            throw new Error('播放地址无效');
          }
          const entry = { provider, quality: type, url: new URL(media).href, expiresAt: now() + ttl };
          if (pending.get(jobKey) === job) {
            remember(candidateKey, entry);
            remember(key, entry);
          }
          return { entry, cached: false };
        } catch (err) {
          const fallbackFor = candidate.provider === 'kw' ? kuwoFallback : candidate.provider === 'mg' ? miguFallback : null;
          if (typeof fallbackFor === 'function') {
            try {
              const resolved = await fallbackFor({
                fetchImpl, raw: candidate.raw, duration: candidate.duration, timeoutMs: Math.min(8000, Math.max(1000, remaining)),
              });
              const url = typeof resolved === 'string' ? resolved :
                (resolved && typeof resolved === 'object' && typeof resolved.url === 'string' ? resolved.url : '');
              if (/^https?:\/\//i.test(url) && URL.canParse(url)) {
                const fallbackQuality = resolved && typeof resolved === 'object' && QUALITYS.includes(resolved.quality) ? resolved.quality : '128k';
                const entry = { provider, quality: fallbackQuality, url: new URL(url).href, expiresAt: now() + ttl };
                if (pending.get(jobKey) === job) {
                  remember(candidateKey, entry);
                  remember(key, entry);
                }
                return { entry, cached: false };
              }
            } catch { /* 回退失败按原错误继续处理 */ }
          }
          const name = LX_PROVIDER_NAMES[provider] ?? provider;
          if (limited(err)) throw new UpstreamError(name + '请求过于频繁，请稍后重试', { status: 429 });
          const reason = String(err.message || '未返回播放地址').replace(/https?:\/\/\S+/gi, '[地址]').slice(0, 80);
          failures.push(name + ' ' + reason);
          return null;
        }
      }
      if (config.providers.some(item => item.id === track.provider)) {
        const first = await attempt(track, quality);
        if (first) return first;
      } else {
        failures.push('当前音源不支持平台：' + track.provider);
      }
      if (allowToggleSource && pending.get(jobKey) === job && now() < deadline) {
        for (const candidate of await matches(config, track, requested, deadline - now())) {
          const result = await attempt(candidate.track, candidate.quality);
          if (result) return result;
        }
      }
      const detail = failures.length > 1 ? failures.join('，') :
        failures[0] + (allowToggleSource && config.providers.some(item => item.id !== track.provider) ? '，未找到其他可用的同曲版本' : '');
      throw new UpstreamError('播放地址解析失败：' + detail);
    })();
    pending.set(jobKey, job);
    try { return await job; }
    finally { if (pending.get(jobKey) === job) pending.delete(jobKey); }
  }

  function clear() {
    cache.clear();
    pending.clear();
  }
  return { resolve, invalidate, clear };
}
