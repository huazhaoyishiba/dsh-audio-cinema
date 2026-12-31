import { randomBytes } from 'node:crypto';
import { fetchCms } from './cms.mjs';
import { rewritePlaylist, isPlaylist } from './m3u8.mjs';
import { FILM_PLAY_PREFIX, FILM_PART_PREFIX } from '../protocol.mjs';
const MAX_SESSIONS = 24;
const MAX_RESOURCES_PER_SESSION = 8192;
const MAX_PLAYLIST_CHARS = 4 * 1024 * 1024;
const FILM_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
function textResult(status, body, extraHeaders = {}) {
  return { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders }, body };
}

function copyStreamHeaders(upstream) {
  const headers = {};
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  return { ...headers, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
}

const PLAYLIST_HEADERS = { 'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export function createMediaProxy({ fetchImpl, timeoutMs, now, streamTtlMs }) {
  const sessions = new Map();

  async function fetchMedia(url, { headers = {}, range, signal, timeoutMs: mediaTimeout = 20000 } = {}) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, mediaTimeout);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const requestHeaders = { 'User-Agent': FILM_UA, Accept: '*/*', ...(range ? { Range: range } : {}), ...headers };
      return await fetchImpl(url, { method: 'GET', headers: requestHeaders, redirect: 'follow', signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error('请求视频资源超时');
      if (signal?.aborted) throw new Error('请求已取消');
      throw new Error(error instanceof Error && error.message ? error.message : '网络请求失败');
    } finally {
      clearTimeout(timer);
    }
  }

  /** 从播放页 HTML/JSON 文本里找可播放的媒体地址：m3u8 优先，其次常见直链扩展名。 */
  function sniffMediaCandidates(text, baseUrl) {
    const source = String(text ?? '')
      .replace(/\\u002[fF]/g, '/')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&');
    const candidates = [];
    const add = (raw) => {
      const candidate = String(raw ?? '').trim().replace(/[),;}]+$/, '');
      if (!candidate) return;
      let absolute;
      try { absolute = new URL(candidate, baseUrl).toString(); } catch { return; }
      if (!/^https?:\/\//i.test(absolute) || candidates.includes(absolute)) return;
      candidates.push(absolute);
    };
    for (const match of source.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
      if (/\.m3u8(?:\?|$)/i.test(match[0])) add(match[0]);
    }
    for (const match of source.matchAll(/["']([^"'\s<>\\]+\.m3u8(?:\?[^"'\s<>\\]*)?)["']/gi)) add(match[1]);
    for (const match of source.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
      if (/\.(mp4|m4v|webm|mov)(?:\?|$)/i.test(match[0])) add(match[0]);
    }
    return candidates;
  }

  async function detectMedia(url) {
    let path = '';
    try { path = new URL(url).pathname.toLowerCase(); } catch { throw new Error('视频地址格式无效'); }
    if (path.includes('.m3u8')) return { url, kind: 'hls' };
    if (/\.(mp4|m4v|webm|mkv|mov|ts|flv|avi|ogv|mp3|m4a|aac)$/.test(path)) return { url, kind: 'direct' };
    let response;
    try {
      response = await fetchMedia(url, { headers: { Range: 'bytes=0-1023' }, timeoutMs: Math.min(timeoutMs, 8000) });
    } catch (error) {
      throw new Error(`无法访问视频地址：${error.message}`);
    }
    try {
      if (!response.ok) throw new Error(`视频地址返回 HTTP ${response.status}`);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      let finalUrl = url;
      try { finalUrl = response.url || url; } catch { /* 保持入参地址 */ }
      let finalPath = '';
      try { finalPath = new URL(finalUrl).pathname.toLowerCase(); } catch { /* 保持空 */ }
      if (contentType.includes('mpegurl') || finalPath.endsWith('.m3u8')) return { url: finalUrl, kind: 'hls' };
      // 返回网页 / JSON 说明这不是媒体直链：不少站点的「yun」线路给的是播放页，页面里内嵌了 index.m3u8。
      // 先在页面里嗅探候选地址并校验播放列表真的可用；找不到再明确报暂不支持，绝不把 HTML 当视频喂给播放器。
      if (contentType.includes('text/html') || contentType.includes('application/xhtml') || contentType.includes('application/json')) {
        let text = '';
        try { text = await response.text(); } catch { /* 读不到正文按无候选处理 */ }
        if (text.length > 512 * 1024) text = text.slice(0, 512 * 1024);
        for (const candidate of sniffMediaCandidates(text, finalUrl)) {
          if (/\.m3u8(?:\?|$)/i.test(candidate)) {
            let playlist;
            try { playlist = await fetchMedia(candidate, { timeoutMs: Math.min(timeoutMs, 8000) }); }
            catch { continue; }
            if (!playlist.ok) { await playlist.body?.cancel().catch(() => {}); continue; }
            let body = '';
            try { body = await playlist.text(); } catch { /* 视为不可用候选 */ }
            if (body.includes('#EXTM3U')) return { url: candidate, kind: 'hls' };
            continue;
          }
          return { url: candidate, kind: 'direct' };
        }
        throw new Error('该线路返回的是网页而非视频流，需要播放解析器嗅探，当前暂不支持；请换用直链或 HLS 线路');
      }
      return { url: finalUrl, kind: 'direct' };
    } finally {
      await response.body?.cancel().catch(() => {});
    }
  }

  function pruneSessions() {
    const cutoff = now();
    for (const [id, session] of sessions) if (session.expiresAt <= cutoff) sessions.delete(id);
    while (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      sessions.delete(oldest);
    }
  }

  function getSession(id) {
    const session = sessions.get(id);
    if (!session) return null;
    if (session.expiresAt <= now()) { sessions.delete(id); return null; }
    return session;
  }

  // 先完成整份清单的登记，再替换旧版本。不同清晰度和音轨可能共享分片。
  function servePlaylist(session, text, baseUrl, manifestUrl) {
    const pending = new Map();
    const tokens = new Set();
    let overflow = false;
    const rewritten = rewritePlaylist(text, baseUrl, (url, { playlist }) => {
      const key = `${playlist ? 'p' : 'r'}|${url}`;
      let token = session.urlToToken.get(key) || pending.get(key)?.token;
      if (!token) {
        if (pending.size >= MAX_RESOURCES_PER_SESSION) { overflow = true; return null; }
        token = randomBytes(9).toString('base64url');
        pending.set(key, { token, url, playlist, key });
      }
      tokens.add(token);
      return `${FILM_PART_PREFIX}${session.id}/${token}`;
    });
    // 只保留主清单仍能到达的子清单，避免直播地址轮换后长期占用配额。
    const retained = new Set();
    const manifests = new Map();
    const reachable = new Set([session.mediaUrl]);
    for (const url of reachable) {
      const entries = url === manifestUrl ? tokens : session.manifests.get(url);
      if (!entries) continue;
      manifests.set(url, entries);
      for (const token of entries) {
        retained.add(token);
        const entry = session.resources.get(token);
        if (entry?.playlist) reachable.add(entry.url);
      }
    }
    if (!reachable.has(manifestUrl)) return textResult(404, '子播放列表已更新，请刷新播放列表');
    if (overflow || retained.size > MAX_RESOURCES_PER_SESSION) {
      return textResult(502, '播放列表资源数量超过上限，请切换线路');
    }
    for (const resource of pending.values()) {
      session.resources.set(resource.token, resource);
      session.urlToToken.set(resource.key, resource.token);
    }
    session.manifests = manifests;
    // 直播窗口滚动时保留最近的旧分片，直到需要回收空间。
    if (session.resources.size > MAX_RESOURCES_PER_SESSION) {
      for (const [token, entry] of session.resources) {
        if (retained.has(token)) continue;
        session.resources.delete(token);
        session.urlToToken.delete(entry.key);
        if (session.resources.size <= MAX_RESOURCES_PER_SESSION) break;
      }
    }
    return { status: 200, headers: PLAYLIST_HEADERS, body: rewritten };
  }

  /** 按 zyfun 的播放约定把剧集播放值转成真实地址：直链原样返回，json: 前缀走接口取 url，其余与 playUrl 拼接后交给嗅探判断。 */
  async function resolveEpisodeUrl(site, rawUrl) {
    const value = String(rawUrl ?? '').trim();
    if (!value) throw new Error('该剧集没有可播放的地址');
    if (/^https?:\/\//i.test(value)) return value;
    const playUrl = site.playUrl || '';
    if (/^json:/i.test(playUrl)) {
      const target = playUrl.slice(5).trim() + value;
      if (!/^https?:\/\//i.test(target)) throw new Error('播放解析地址无效');
      let payload;
      try {
        const fetched = await fetchCms(target, { fetchImpl, timeoutMs: Math.min(timeoutMs, 10000), maxChars: 512 * 1024 });
        payload = JSON.parse(String(fetched.text ?? '').replace(/^\uFEFF/, '').trim());
      } catch (error) {
        throw new Error(`解析播放地址失败：${error instanceof Error ? error.message : String(error)}`);
      }
      const candidate = payload?.url ?? payload?.data?.url ?? payload?.data?.data?.url;
      if (typeof candidate !== 'string' || !/^https?:\/\//i.test(candidate)) throw new Error('播放解析接口没有返回可用的视频地址');
      return candidate;
    }
    if (/^https?:\/\//i.test(playUrl)) return playUrl + value;
    throw new Error('该剧集地址需要播放解析器转换，但站点未配置 playUrl，当前暂不支持');
  }

  async function open(site, info, lineIndex, episodeIndex) {
    const line = info.lines[lineIndex];
    if (!line) throw new Error('播放线路不存在，请重新选择剧集');
    const episode = line.episodes[episodeIndex];
    if (!episode) throw new Error('该集不存在，请重新选择剧集');
    const sourceUrl = await resolveEpisodeUrl(site, episode.url);
    const { url: mediaUrl, kind } = await detectMedia(sourceUrl);
    pruneSessions();
    const id = randomBytes(24).toString('base64url');
    sessions.set(id, {
      id, siteId: info.siteId, videoId: info.videoId, mediaUrl, kind,
      createdAt: now(), expiresAt: now() + streamTtlMs,
      resources: new Map(), urlToToken: new Map(), manifests: new Map(),
    });
    return {
      sessionId: id,
      url: `${FILM_PLAY_PREFIX}${id}/${kind === 'hls' ? 'master.m3u8' : 'media'}`,
      kind, title: info.name, episodeName: episode.name, lineName: line.name, episodeIndex,
    };
  }

  async function servePlay(session, { range, signal }) {
    if (session.kind === 'direct') {
      let upstream;
      try { upstream = await fetchMedia(session.mediaUrl, { range, signal }); }
      catch (error) { return textResult(502, `视频加载失败：${error.message}`); }
      if (!upstream.ok) {
        const status = upstream.status;
        const contentRange = upstream.headers.get('content-range');
        await upstream.body?.cancel().catch(() => {});
        const outStatus = status === 404 ? 404 : status === 416 ? 416 : 502;
        return textResult(outStatus, `视频地址请求失败（HTTP ${status}）`, contentRange ? { 'Content-Range': contentRange } : {});
      }
      return { status: upstream.status, headers: copyStreamHeaders(upstream), body: upstream.body };
    }
    let upstream;
    try { upstream = await fetchMedia(session.mediaUrl, { signal, timeoutMs: 15000 }); }
    catch (error) { return textResult(502, `播放列表加载失败：${error.message}`); }
    if (!upstream.ok) {
      const status = upstream.status;
      await upstream.body?.cancel().catch(() => {});
      return textResult(status === 404 ? 404 : 502, `播放列表请求失败（HTTP ${status}）`);
    }
    let text;
    try { text = await upstream.text(); } catch { return textResult(502, '播放列表读取失败'); }
    if (text.length > MAX_PLAYLIST_CHARS) return textResult(502, '播放列表过大');
    if (!isPlaylist(text)) return textResult(502, '播放地址返回的不是有效的 HLS 播放列表');
    const finalUrl = upstream.url || session.mediaUrl;
    return servePlaylist(session, text, finalUrl, session.mediaUrl);
  }

  async function servePart(session, resource, { range, signal }) {
    if (resource.playlist) {
      let upstream;
      try { upstream = await fetchMedia(resource.url, { signal, timeoutMs: 15000 }); }
      catch (error) { return textResult(502, `子播放列表加载失败：${error.message}`); }
      if (!upstream.ok) {
        const status = upstream.status;
        await upstream.body?.cancel().catch(() => {});
        return textResult(status === 404 ? 404 : 502, `子播放列表请求失败（HTTP ${status}）`);
      }
      let text;
      try { text = await upstream.text(); } catch { return textResult(502, '子播放列表读取失败'); }
      if (text.length > MAX_PLAYLIST_CHARS) return textResult(502, '子播放列表过大');
      if (!isPlaylist(text)) return textResult(502, '子播放列表内容无效');
      const finalUrl = upstream.url || resource.url;
      return servePlaylist(session, text, finalUrl, resource.url);
    }
    let upstream;
    try { upstream = await fetchMedia(resource.url, { range, signal }); }
    catch (error) { return textResult(502, `视频分片加载失败：${error.message}`); }
    if (!upstream.ok) {
      const status = upstream.status;
      const contentRange = upstream.headers.get('content-range');
      await upstream.body?.cancel().catch(() => {});
      const outStatus = status === 404 ? 404 : status === 416 ? 416 : 502;
      return textResult(outStatus, `视频分片请求失败（HTTP ${status}）`, contentRange ? { 'Content-Range': contentRange } : {});
    }
    return { status: upstream.status, headers: copyStreamHeaders(upstream), body: upstream.body };
  }

  /** 同源代理入口：pathname 以 FILM_PLAY_PREFIX / FILM_PART_PREFIX 开头。 */
  async function serve(pathname, { range, signal } = {}) {
    let rest = '';
    let isPlay = false;
    if (pathname.startsWith(FILM_PLAY_PREFIX)) { rest = pathname.slice(FILM_PLAY_PREFIX.length); isPlay = true; }
    else if (pathname.startsWith(FILM_PART_PREFIX)) { rest = pathname.slice(FILM_PART_PREFIX.length); }
    else return textResult(404, '资源不存在');
    const [rawId = '', token = ''] = rest.split('/');
    if (!/^[A-Za-z0-9_-]{32,64}$/.test(rawId)) return textResult(404, '播放会话不存在或已过期');
    const session = getSession(rawId);
    if (!session) return textResult(404, '播放会话不存在或已过期，请重新播放');
    if (isPlay) return servePlay(session, { range, signal });
    const resource = session.resources.get(token);
    if (!resource) return textResult(404, '视频分片地址已失效，请重新播放');
    return servePart(session, resource, { range, signal });
  }

  return { open, serve, sessionCount: () => sessions.size };
}
