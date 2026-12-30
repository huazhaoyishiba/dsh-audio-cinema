// DeepSeek Harness Host 入口：注册音乐/影视两个存储域、远端服务与同源流代理路由。
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import z from '@deepseek-ai/schemastery';
import { z as schema } from 'zod';
import { defineDomain } from '@deepseek-ai/dsh-storage-domain';
import { bindTypertRemote } from '@deepseek-ai/dsh-typert-protocol';
import { createCinema } from './engine.mjs';
import { createFilmEngine } from './film/engine.mjs';
import { PACKAGE_ID, NAMESPACE, INVOCATIONS, STREAM_PREFIX } from './protocol.mjs';

export const name = 'dsh-audio-cinema';
export const inject = ['storageDomain', 'typert'];
export const Config = z.object({
  requestTimeoutMs: z.number().step(1).min(1000).max(120000).default(15000),
  streamTtlHours: z.number().step(1).min(1).max(24).default(6),
});

const domainSpec = defineDomain({
  name: 'audio_cinema',
  version: 1,
  tables: {},
  global: {
    initial: { schemaVersion: 1, sources: [], activeSourceId: null, settings: {}, favorites: [], history: [] },
    schema: schema.custom((value) => {
      if (!value || typeof value !== 'object' || value.schemaVersion !== 1) return false;
      if (!Array.isArray(value.sources) || !Array.isArray(value.favorites) || !Array.isArray(value.history)) return false;
      return true;
    }),
  },
});

// 影视模块独立存储域：与音乐数据分开落盘，两套引擎各自持有内存副本时不会互相覆盖。
const filmDomainSpec = defineDomain({
  name: 'audio_cinema_film',
  version: 1,
  tables: {},
  global: {
    initial: { schemaVersion: 1, sources: [], history: [], favorites: [], settings: { scope: 'site', currentSiteId: null } },
    schema: schema.custom((value) => {
      if (!value || typeof value !== 'object' || value.schemaVersion !== 1) return false;
      if (!Array.isArray(value.sources) || !Array.isArray(value.history) || !Array.isArray(value.favorites)) return false;
      return true;
    }),
  },
});

const ROUTE_PATH = STREAM_PREFIX.replace(/\/$/, '');
const FILM_ROUTE_PATH = '/audio-cinema/film';

/** 把引擎代理结果（{status, headers, body}）换算成标准 Response。 */
function toResponse(result) {
  if (!result) return new Response(null, { status: 204 });
  const headers = new Headers(result.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  const nullBody = result.status === 204 || result.status === 304 || !result.body;
  return new Response(nullBody ? null : result.body, { status: result.status, headers });
}

/**
 * 音频流路由的唯一实现：把同源请求换算成 engine.proxy 的响应。
 * 0.4.x 的 webServer 以 resource(request) → Response 调用；0.1.x 只认 handler(req, res)，
 * 两种形态共用这个函数，见下方 register 处。
 */
async function streamResponse(engine, request) {
  const url = new URL(request.url);
  const ticket = url.pathname.startsWith(`${ROUTE_PATH}/`) ? url.pathname.slice(ROUTE_PATH.length + 1) : '';
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(ticket)) return new Response(null, { status: 404 });
  const result = await engine.proxy(ticket, {
    range: request.headers.get('range') ?? undefined,
    signal: request.signal,
    method: request.method,
  });
  return toResponse(result);
}

/** 影视流路由：路径由引擎按 play/part 前缀再解析，这里只做 HTTP 形态转换。 */
async function filmResponse(filmEngine, request) {
  const url = new URL(request.url);
  const result = await filmEngine.serve(url.pathname, {
    range: request.headers.get('range') ?? undefined,
    signal: request.signal,
  });
  return toResponse(result);
}

/** 老版 webServer 的 handler(req, res) 适配层（0.1.5-rc.1 的 Web 模式没有 resource 路由）。 */
function nodeStreamHandler(responseOf, failureText) {
  return async function serveNodeStream(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    const controller = new AbortController();
    const onClose = () => controller.abort();
    res.once('close', onClose);
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        for (const item of typeof value === 'string' ? [value] : value ?? []) headers.append(name, item);
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const response = await responseOf(new Request(url, { method: req.method, headers, signal: controller.signal }));
      for (const [name, value] of response.headers) res.setHeader(name, value);
      res.writeHead(response.status);
      if (req.method === 'HEAD' || !response.body) {
        await response.body?.cancel().catch(() => {});
        res.end();
        return;
      }
      await pipeline(Readable.fromWeb(response.body), res);
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(failureText);
      } else {
        res.destroy();
      }
    } finally {
      res.off('close', onClose);
    }
  };
}

// 端点只依赖两个引擎。由宿主注册普通服务，避免旧版 Typert 在新版 Cordis 上读取 ctx.root。
export class CinemaService {
  constructor(engine, film) {
    this.engine = engine;
    this.film = film;
    this.typertRemote = bindTypertRemote(this, NAMESPACE);
  }
  state() {
    return this.engine.state();
  }
  action(input) {
    return this.engine.dispatch(input);
  }
  search(input) {
    return this.engine.search(input);
  }
  playlists(input) {
    return this.engine.playlists(input);
  }
  playlistTracks(input) {
    return this.engine.playlistTracks(input);
  }
  recommend(input) {
    return this.engine.recommend(input ?? {});
  }
  resolve(input) {
    return this.engine.resolveUrl(input);
  }
  lyric(input) {
    return this.engine.lyric(input);
  }
  exportSources() {
    return this.engine.exportSources();
  }
  filmState() {
    return this.film.state();
  }
  filmAction(input) {
    return this.film.dispatch(input);
  }
  filmExportSites() {
    return this.film.exportSites();
  }
  filmSearch(input) {
    return this.film.search(input);
  }
  filmHome() {
    return this.film.home();
  }
  filmBrowse(input) {
    return this.film.browse(input);
  }
  filmDetail(input) {
    return this.film.detail(input);
  }
  filmPlay(input) {
    return this.film.play(input);
  }
}

export async function apply(ctx, config) {
  const domain = await ctx.storageDomain.open(domainSpec);
  const filmDomain = await ctx.storageDomain.open(filmDomainSpec);
  const engine = createCinema({
    load: () => domain.global.get(),
    save: (value) => domain.global.set(value),
    timeoutMs: config.requestTimeoutMs,
    streamTtlMs: config.streamTtlHours * 3600 * 1000,
  });
  const film = createFilmEngine({
    load: () => filmDomain.global.get(),
    save: (value) => filmDomain.global.set(value),
    timeoutMs: config.requestTimeoutMs,
    streamTtlMs: config.streamTtlHours * 3600 * 1000,
  });
  try {
    await engine.ensure();
    await film.ensure();
  } catch (error) {
    await filmDomain.close();
    await domain.close();
    throw error;
  }
  ctx.effect(() => async () => {
    engine.dispose();
    await filmDomain.close();
    await domain.close();
  });
  ctx.provide(NAMESPACE, new CinemaService(engine, film));
  ctx.typert.register({ package: PACKAGE_ID, face: 'host', schemas: [], model: { services: [], events: [], objects: [] }, invocations: INVOCATIONS });

  // 音频流路由：匿名可达，但只能读取由 resolve 签发的随机票据，票据不可猜测且会过期。
  // 同时提供 handler 与 resource：0.1.x 的 webServer 只调用 handler，0.4.x 只调用 resource。
  ctx.inject(['webServer'], (scope) => {
    const serveNodeStream = nodeStreamHandler((request) => streamResponse(engine, request), '音频流代理失败');
    const serveNodeFilmStream = nodeStreamHandler((request) => filmResponse(film, request), '视频流代理失败');
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: ROUTE_PATH,
      auth: 'anonymous',
      resource: (request) => streamResponse(engine, request),
      handler: (req, res) => serveNodeStream(req, res),
    }));
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: FILM_ROUTE_PATH,
      auth: 'anonymous',
      resource: (request) => filmResponse(film, request),
      handler: (req, res) => serveNodeFilmStream(req, res),
    }));
  });
}
