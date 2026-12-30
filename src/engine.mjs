// 音影院服务端引擎：音源注册表、配置导入、搜索/播放地址/歌词解析与流票据。
import { randomBytes } from 'node:crypto';
import { STREAM_PREFIX, QUALITYS, PLAY_MODES, MAX_CONFIG_BYTES, MAX_BACKUP_BYTES, parseAction, parseSearchInput, parseResolveInput, parseSearchResult } from './protocol.mjs';
import { parseSourceText, validateMusicBackup, MUSIC_BACKUP_FORMAT, MUSIC_BACKUP_VERSION } from './source-schema.mjs';
import { renderTemplate, renderDeep, resolveValue, bitrateFor, sanitizeRaw, parseDuration, getPath } from './template.mjs';
import { UpstreamError, upstreamText, upstreamJson } from './upstream.mjs';
import { LxManager, looksLikeLxScript, parseLxMeta, lxSourceId, buildLxConfig } from './music/lx-runtime.mjs';
import { searchLx, lxItemToTrack, LX_SEARCH_PROVIDERS } from './music/lx-sdk.mjs';
import { fetchLxCover, fetchLxLyric } from './music/lx-media.mjs';
import { createLxPlayback, pickQuality } from './music/lx-playback.mjs';

export { pickQuality };
// 热门推荐兜底源：部分网络直连 music.163.com 会被重置，此时改走公开的 Meting 镜像取同一张网易云热歌榜。
const NETEASE_CHART_MIRROR = 'https://api.injahow.cn/meting/?server=netease&type=playlist&id=3778678';

/** 从 Meting 返回的播放/歌词地址里还原网易云歌曲 id。 */
function mirrorSongId(song) {
  for (const field of ['url', 'lrc']) {
    const value = typeof song?.[field] === 'string' ? song[field] : '';
    const match = value.match(/[?&]id=(\d+)/);
    if (match) return Number(match[1]);
  }
  return 0;
}

/** 镜像兜底时封面仍指向网易云 CDN（部分网络同样不可达），改由公共图片代理取回。 */
function mirrorCover(url, size = 88) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  return `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=${size}&h=${size}&fit=cover&output=jpg`;
}

const MAX_TICKETS = 512;
const MAX_FAVORITES = 500;
const MAX_HISTORY = 200;

export function trackKey(track) {
  return `${track.provider ?? ''}|${track.id}`;
}

function defaultState() {
  return {
    schemaVersion: 1,
    sources: [],
    activeSourceId: null,
    settings: { quality: '128k', volume: 0.8, playMode: 'list' },
    favorites: [],
    history: [],
  };
}

function headerDefaults(headers, withBody) {
  const out = { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8', ...headers };
  if (withBody && !Object.keys(out).some((key) => key.toLowerCase() === 'content-type')) out['Content-Type'] = 'application/json';
  return out;
}

function normalizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object' || raw.schemaVersion !== 1) return base;
  const state = { ...base, ...raw, settings: { ...base.settings, ...(raw.settings ?? {}) } };
  // 不再内置任何音源；旧版本存下的内置互联网档案馆条目在加载时静默迁移掉。
  state.sources = (Array.isArray(raw.sources) ? raw.sources : []).filter((entry) => {
    const config = entry?.config;
    return config && typeof config === 'object' && config.builtin !== 'archive' && config.id !== 'builtin-archive' && Array.isArray(config.providers) && Array.isArray(config.qualitys);
  });
  state.favorites = Array.isArray(raw.favorites) ? raw.favorites.slice(0, MAX_FAVORITES) : [];
  state.history = Array.isArray(raw.history) ? raw.history.slice(0, MAX_HISTORY) : [];
  if (!QUALITYS.includes(state.settings.quality)) state.settings.quality = '320k';
  if (!PLAY_MODES.includes(state.settings.playMode)) state.settings.playMode = 'list';
  if (typeof state.settings.volume !== 'number' || !Number.isFinite(state.settings.volume)) state.settings.volume = 0.8;
  if (typeof state.activeSourceId !== 'string' || !state.sources.some((entry) => entry?.config?.id === state.activeSourceId)) {
    state.activeSourceId = state.sources[0]?.config?.id ?? null;
  }
  const active = state.sources.find((entry) => entry.config?.id === state.activeSourceId);
  if (active) state.settings.quality = pickQuality(state.settings.quality, active.config.qualitys);
  return state;
}

function absolute(url, base) {
  if (!url) return '';
  try { return new URL(url, base).toString(); } catch { return ''; }
}

export function createCinema({ load, save, fetchImpl = globalThis.fetch, timeoutMs = 15000, now = Date.now, streamTtlMs = 6 * 3600 * 1000, lx = null }) {
  let state = null;
  const tickets = new Map();
  let queue = Promise.resolve();
  let initialized = null;
  const lxManager = lx ?? new LxManager({ fetchImpl, requestTimeoutMs: Math.max(timeoutMs, 30000) });

  const playback = createLxPlayback({ manager: lxManager, fetchImpl, timeoutMs, now, streamTtlMs });

  const ensure = () => {
    if (!initialized) initialized = Promise.resolve(load()).then((raw) => { state = normalizeState(raw); });
    return initialized;
  };

  function snapshot() {
    return {
      schemaVersion: 1,
      sources: state.sources.map((entry) => ({
        id: entry.config.id,
        name: entry.config.name,
        description: entry.config.description ?? '',
        author: entry.config.author ?? '',
        homepage: entry.config.homepage ?? '',
        kind: entry.config.kind ?? 'config',
        providers: entry.config.providers.map((p) => ({ id: p.id, name: p.name })),
        qualitys: [...entry.config.qualitys],
        origin: entry.origin ?? { type: 'config' },
        importedAt: entry.importedAt ?? null,
      })),
      activeSourceId: state.activeSourceId,
      settings: { ...state.settings },
      favorites: state.favorites,
      history: state.history,
    };
  }

  function mutate(action, fn) {
    const run = queue.then(async () => {
      await ensure();
      const next = structuredClone(state);
      await fn(next);
      await save(next);
      if (action.type === 'source.import' || action.type === 'source.remove') playback.clear();
      state = next;
      return snapshot();
    });
    queue = run.catch(() => {});
    return run;
  }

  function entryOf(current, id) {
    const entry = current.sources.find((item) => item.config.id === id);
    if (!entry) throw new Error('音源不存在或已被移除');
    return entry;
  }

  function activeFor(current, explicitId) {
    if (explicitId) return entryOf(current, explicitId);
    const id = current.activeSourceId;
    const entry = id ? current.sources.find((item) => item.config.id === id) : null;
    if (!entry) throw new Error('还没有可用的音源，请先在「音源管理」中导入或启用一个音源');
    return entry;
  }

  function pickSource(current, track, explicitId) {
    const id = explicitId || track.sourceId || current.activeSourceId;
    try { return entryOf(current, id); }
    catch {
      // 收藏/历史里的歌曲可能来自已移除的音源；回退到当前音源，由适配器判断是否可用。
      return activeFor(current, null);
    }
  }

  async function requestFor(config, section, vars) {
    const def = config[section];
    const renderedUrl = renderTemplate(def.url, vars);
    let parsed;
    try { parsed = new URL(renderedUrl); } catch { throw new UpstreamError('音源地址模板渲染结果不是合法 URL'); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new UpstreamError('音源地址模板仅支持 http/https');
    const hasBody = def.body !== undefined && def.body !== null;
    const method = def.method ?? (hasBody ? 'POST' : 'GET');
    const headers = renderDeep(def.headers ?? {}, vars);
    const options = { method, headers: headerDefaults(headers, method !== 'GET'), timeoutMs };
    if (method !== 'GET' && hasBody) {
      const rendered = renderDeep(def.body, vars);
      options.body = typeof rendered === 'string' ? rendered : JSON.stringify(rendered);
    }
    return { url: parsed.toString(), options };
  }

  function itemContext(item, base) {
    return item && typeof item === 'object' ? { ...item, item, ...base } : { item, ...base };
  }

  async function searchConfigSource(config, input) {
    const provider = input.provider || config.providers[0].id;
    if (!config.providers.some((p) => p.id === provider)) throw new UpstreamError(`音源「${config.name}」不支持平台：${provider}`);
    const vars = { keyword: input.keyword, page: input.page, limit: input.limit, provider };
    const { url, options } = await requestFor(config, 'search', vars);
    const data = await upstreamJson(fetchImpl, url, options);
    const listPath = renderTemplate(config.search.list, vars).trim();
    const list = listPath === '' || listPath === '.' ? data : getPath(data, listPath);
    if (!Array.isArray(list)) throw new UpstreamError('搜索结果格式不符合音源配置（list 未取到数组）');
    const origin = new URL(url).origin;
    const tracks = [];
    for (const item of list.slice(0, 100)) {
      const ctx = itemContext(item, vars);
      const id = resolveValue(config.search.map.id, ctx).trim();
      const title = resolveValue(config.search.map.title, ctx).trim();
      if (!id || !title) continue;
      const coverRaw = config.search.map.cover ? resolveValue(config.search.map.cover, ctx).trim() : '';
      const rawValue = sanitizeRaw(item);
      tracks.push({
        id: id.slice(0, 200),
        title: title.slice(0, 300),
        artist: (config.search.map.artist ? resolveValue(config.search.map.artist, ctx).trim() : '').slice(0, 300),
        album: (config.search.map.album ? resolveValue(config.search.map.album, ctx).trim() : '').slice(0, 300),
        cover: /^https?:\/\//i.test(coverRaw) ? coverRaw.slice(0, 2000) : (/^\/\//.test(coverRaw) ? `https:${coverRaw}` : absolute(coverRaw, origin)).slice(0, 2000),
        duration: config.search.map.duration ? parseDuration(resolveValue(config.search.map.duration, ctx).trim()) : 0,
        provider,
        sourceId: config.id,
        raw: rawValue,
      });
    }
    const hasMore = config.search.hasMore !== undefined ? config.search.hasMore && list.length > 0 : list.length >= input.limit;
    return { tracks, page: input.page, hasMore, keyword: input.keyword, sourceId: config.id, provider };
  }

  async function searchLxSource(config, input) {
    const provider = input.provider || config.providers[0]?.id || '';
    if (!config.providers.some((p) => p.id === provider)) throw new UpstreamError(`音源「${config.name}」不支持平台：${provider}`);
    if (!LX_SEARCH_PROVIDERS.includes(provider)) throw new UpstreamError(`音源「${config.name}」不支持平台：${provider}`);
    // 懒启动脚本：搜索即校验脚本仍可初始化，同时为后续 musicUrl 调用准备好 Worker。
    await lxManager.ensure(config);
    const result = await searchLx(provider, { keyword: input.keyword, page: input.page, limit: input.limit, fetchImpl, timeoutMs: Math.max(timeoutMs, 10000) });
    const tracks = [];
    for (const item of result.list.slice(0, 100)) {
      const track = lxItemToTrack(provider, item, config.id);
      if (track) tracks.push(track);
    }
    const total = Number.isFinite(result.total) ? result.total : 0;
    const hasMore = result.list.length > 0 && (total > 0 ? input.page * input.limit < total : result.list.length >= input.limit);
    return { tracks, page: input.page, hasMore, keyword: input.keyword, sourceId: config.id, provider };
  }

  function exportOrigin(entry) {
    const origin = entry?.origin;
    if (origin?.type === 'url' && typeof origin.url === 'string' && origin.url.length <= 4096) {
      try {
        const parsed = new URL(origin.url);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return { type: 'url', url: origin.url };
      } catch { /* 无效来源地址不写入备份 */ }
    }
    return { type: 'text' };
  }

  /** 导出完整音源备份：JSON 配置保留请求模板，LX 音源保留原始脚本，可再次通过「导入音源」恢复。 */
  async function exportSources() {
    await ensure();
    if (!state.sources.length) throw new Error('还没有可导出的音源');
    if (state.sources.length > 100) throw new Error('音源数量超过 100 个，无法导出');
    return {
      format: MUSIC_BACKUP_FORMAT,
      version: MUSIC_BACKUP_VERSION,
      exportedAt: new Date(now()).toISOString(),
      activeSourceId: state.activeSourceId ?? null,
      sources: state.sources.map((entry) => {
        const config = entry.config;
        const origin = exportOrigin(entry);
        if (config.kind === 'lx') {
          return {
            kind: 'lx', id: config.id, script: String(config.script ?? ''),
            originUrl: typeof config.originUrl === 'string' ? config.originUrl : '', origin,
          };
        }
        return { kind: 'config', config: structuredClone(config), origin };
      }),
    };
  }

  function parseMusicBackupText(body) {
    const trimmed = typeof body === 'string' ? body.replace(/^\uFEFF/, '').trim() : '';
    if (!trimmed.startsWith('{')) return null;
    let data;
    try { data = JSON.parse(trimmed); } catch { return null; }
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.format !== MUSIC_BACKUP_FORMAT) return null;
    try { return validateMusicBackup(data); }
    catch (error) { throw new Error(`导入失败：${error instanceof Error ? error.message : String(error)}`); }
  }

  async function applyMusicBackup(next, backup) {
    const prepared = [];
    const created = [];
    try {
      for (const source of backup.sources) {
        if (source.kind === 'config') {
          prepared.push({ entry: { config: source.config, origin: source.origin, importedAt: now() } });
          continue;
        }
        const meta = parseLxMeta(source.script);
        const inst = lxManager.create(source.script, { ...meta, rawScript: source.script });
        created.push(inst);
        const caps = await inst.ready;
        const config = buildLxConfig(source.script, meta, source.id, source.originUrl);
        config.providers = caps.providers;
        config.providerQualitys = caps.providerQualitys;
        config.qualitys = caps.qualitys;
        prepared.push({ entry: { config, origin: source.origin, importedAt: now() }, lxInst: inst });
      }
    } catch (error) {
      for (const inst of created) {
        try { lxManager.disposeInstance(inst); } catch { /* 忽略清理异常 */ }
      }
      throw new Error(`导入失败：${error instanceof Error ? error.message : String(error)}`);
    }
    for (const item of prepared) {
      const config = item.entry.config;
      const index = next.sources.findIndex((existing) => existing?.config?.id === config.id);
      if (config.kind === 'lx') lxManager.install(config.id, item.lxInst);
      else if (index >= 0 && next.sources[index]?.config?.kind === 'lx') lxManager.remove(config.id);
      if (index >= 0) next.sources[index] = item.entry;
      else next.sources.push(item.entry);
    }
    const wanted = backup.activeSourceId && next.sources.some((entry) => entry.config.id === backup.activeSourceId)
      ? backup.activeSourceId
      : prepared[prepared.length - 1].entry.config.id;
    next.activeSourceId = wanted;
    const active = next.sources.find((entry) => entry.config.id === wanted);
    next.settings.quality = pickQuality(next.settings.quality, active?.config.qualitys ?? []);
  }

  return {
    ensure,

    async state() {
      await ensure();
      return snapshot();
    },

    async exportSources() {
      return exportSources();
    },

    async dispatch(rawAction) {
      const action = parseAction(rawAction);
      const backup = action.type === 'source.import' && !action.input.url ? parseMusicBackupText(action.input.text) : null;
      return mutate(action, async (next) => {
        if (backup) {
          await applyMusicBackup(next, backup);
          return;
        }
        switch (action.type) {
          case 'source.import': {
            let body;
            if (action.input.url) {
              const text = await upstreamText(fetchImpl, action.input.url, {
                timeoutMs: Math.max(timeoutMs, 10000),
                maxBytes: MAX_BACKUP_BYTES + 1,
                headers: { Accept: 'application/json, text/plain, */*' },
              });
              if (Buffer.byteLength(text, 'utf8') > MAX_BACKUP_BYTES) throw new UpstreamError('导入内容过大（上限 4 MB）');
              body = text;
            } else body = action.input.text;
            const fetchedBackup = parseMusicBackupText(body);
            if (fetchedBackup) {
              await applyMusicBackup(next, fetchedBackup);
              return;
            }
            if (Buffer.byteLength(body, 'utf8') > MAX_CONFIG_BYTES) throw new Error('音源配置过大（上限 512 KB）');
            if (looksLikeLxScript(body)) {
              // 落雪音乐自定义源：在隔离 Worker 中执行脚本，用 inited 声明决定平台与音质。
              const meta = parseLxMeta(body);
              const id = lxSourceId(action.input.url || '', meta);
              const inst = lxManager.create(body, { ...meta, rawScript: body });
              let caps;
              try { caps = await inst.ready; }
              catch (error) {
                lxManager.disposeInstance(inst);
                throw new Error(`导入失败：${error.message}`);
              }
              lxManager.install(id, inst);
              const config = buildLxConfig(body, meta, id, action.input.url || '');
              config.providers = caps.providers;
              config.providerQualitys = caps.providerQualitys;
              config.qualitys = caps.qualitys;
              const entry = { config, origin: action.input.url ? { type: 'url', url: action.input.url } : { type: 'text' }, importedAt: now() };
              const index = next.sources.findIndex((item) => item.config.id === config.id);
              if (index >= 0) next.sources[index] = entry;
              else next.sources.push(entry);
              next.activeSourceId = config.id;
              next.settings.quality = pickQuality(next.settings.quality, config.qualitys);
              return;
            }
            let configs;
            try { configs = parseSourceText(body); } catch (error) { throw new Error(`导入失败：${error.message}`); }
            for (const config of configs) {
              const entry = { config, origin: action.input.url ? { type: 'url', url: action.input.url } : { type: 'text' }, importedAt: now() };
              const index = next.sources.findIndex((item) => item.config.id === config.id);
              if (index >= 0 && next.sources[index]?.config?.kind === 'lx') lxManager.remove(next.sources[index].config.id);
              if (index >= 0) next.sources[index] = entry;
              else next.sources.push(entry);
            }
            // 导入即启用：把最后导入的音源设为当前音源。
            const imported = configs[configs.length - 1];
            next.activeSourceId = imported.id;
            next.settings.quality = pickQuality(next.settings.quality, imported.qualitys);
            return;
          }
          case 'source.remove': {
            const entry = entryOf(next, action.id);
            if (entry.config.kind === 'lx') lxManager.remove(action.id);
            next.sources = next.sources.filter((item) => item.config.id !== action.id);
            if (next.activeSourceId === action.id) next.activeSourceId = next.sources[0]?.config.id ?? null;
            if (next.activeSourceId) {
              const active = next.sources.find((item) => item.config.id === next.activeSourceId);
              next.settings.quality = pickQuality(next.settings.quality, active.config.qualitys);
            }
            return;
          }
          case 'source.setActive': {
            const entry = entryOf(next, action.id);
            next.activeSourceId = entry.config.id;
            next.settings.quality = pickQuality(next.settings.quality, entry.config.qualitys);
            return;
          }
          case 'settings.update': {
            next.settings = { ...next.settings, ...action.settings };
            if (next.activeSourceId) {
              const active = next.sources.find((item) => item.config.id === next.activeSourceId);
              if (active && action.settings.quality !== undefined && !active.config.qualitys.includes(next.settings.quality)) {
                throw new Error(`当前音源不支持音质 ${next.settings.quality}`);
              }
            }
            return;
          }
          case 'favorite.toggle': {
            const key = trackKey(action.track);
            const index = next.favorites.findIndex((item) => trackKey(item) === key);
            if (index >= 0) next.favorites.splice(index, 1);
            else {
              if (next.favorites.length >= MAX_FAVORITES) throw new Error('收藏夹已满（上限 500 首）');
              next.favorites.unshift(action.track);
            }
            return;
          }
          case 'history.add': {
            const key = trackKey(action.track);
            next.history = [action.track, ...next.history.filter((item) => trackKey(item) !== key)].slice(0, MAX_HISTORY);
            return;
          }
          case 'track.cover': {
            const key = trackKey(action.track);
            const fill = (item) => (trackKey(item) === key && !item.cover ? { ...item, cover: action.track.cover } : item);
            next.favorites = next.favorites.map(fill);
            next.history = next.history.map(fill);
            return;
          }
          case 'history.clear':
            next.history = [];
            return;
        }
      });
    },

    async search(raw) {
      const input = parseSearchInput(raw);
      await ensure();
      const entry = input.sourceId ? entryOf(state, input.sourceId) : activeFor(state, null);
      const config = entry.config;
      const result = config.kind === 'lx' ? await searchLxSource(config, input) : await searchConfigSource(config, input);
      return parseSearchResult(result);
    },

    /** 热门推荐：取网易云热歌榜（只用于首页展示；播放仍走当前 LX 音源的 wy 平台脚本解析）。 */
    async recommend() {
      await ensure();
      const entry = state.sources.find((item) => item.config.id === state.activeSourceId) || null;
      const config = entry?.config;
      const empty = { tracks: [], page: 1, hasMore: false, keyword: '', sourceId: config?.id || '', provider: '' };
      if (!config) return empty;
      const providers = (config.providers || []).map((p) => p.id);
      if (config.kind !== 'lx' || !providers.includes('wy')) return empty;
      const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
      let payload = null;
      let failure = null;
      const tryLoad = (url, timeout, headers) => upstreamJson(fetchImpl, url, { timeoutMs: timeout, maxBytes: 2 * 1024 * 1024, headers });
      try {
        payload = await tryLoad('https://music.163.com/api/v6/playlist/detail?id=3778678&n=20', Math.min(Math.max(timeoutMs, 3000), 6000), {
          'User-Agent': userAgent,
          Referer: 'https://music.163.com/',
          Accept: 'application/json, text/plain, */*',
        });
      } catch (primaryError) {
        try {
          payload = await tryLoad(NETEASE_CHART_MIRROR, Math.max(timeoutMs, 10000), {
            'User-Agent': userAgent,
            Accept: 'application/json, text/plain, */*',
          });
        } catch (mirrorError) {
          failure = mirrorError;
        }
      }
      if (!payload) {
        throw new UpstreamError('热门推荐加载失败：' + (failure instanceof Error ? failure.message : '网络错误'));
      }
      const tracks = [];
      if (Array.isArray(payload)) {
        // Meting 镜像： [{ name, artist, url, pic, lrc }]，url 形如 ...&type=url&id=<歌曲id>
        for (const song of payload) {
          if (!song || typeof song.name !== 'string' || !song.name) continue;
          const songmid = mirrorSongId(song);
          if (!songmid) continue;
          const cover = mirrorCover(song.pic);
          const item = {
            singer: typeof song.artist === 'string' ? song.artist : '',
            name: song.name,
            albumName: '',
            albumId: '',
            source: 'wy',
            interval: 0,
            songmid,
            img: cover,
            lrc: null,
            types: [],
            _types: {},
            typeUrl: {},
          };
          const track = lxItemToTrack('wy', item, config.id);
          if (track) tracks.push(track);
          if (tracks.length >= 12) break;
        }
      } else {
        const list = payload && payload.playlist && Array.isArray(payload.playlist.tracks) ? payload.playlist.tracks : [];
        for (const song of list) {
          if (!song || song.id === undefined || song.id === null || !song.name) continue;
          const ar = Array.isArray(song.ar) ? song.ar : [];
          const al = song.al || {};
          const types = [];
          const typeMap = {};
          const add = (type, size) => { if (size) { types.push({ type, size: String(size) }); typeMap[type] = { size: String(size) }; } };
          add('128k', song.l && song.l.size);
          add('320k', song.h && song.h.size);
          add('flac', song.sq && song.sq.size);
          add('flac24bit', song.hr && song.hr.size);
          const item = {
            singer: ar.map((a) => a && a.name).filter(Boolean).join('、'),
            name: song.name,
            albumName: al.name || '',
            albumId: al.id || '',
            source: 'wy',
            interval: Math.round((Number(song.dt) || 0) / 1000),
            songmid: song.id,
            img: al.picUrl || null,
            lrc: null,
            types,
            _types: typeMap,
            typeUrl: {},
          };
          const track = lxItemToTrack('wy', item, config.id);
          if (track) tracks.push(track);
          if (tracks.length >= 12) break;
        }
      }
      return { tracks, page: 1, hasMore: false, keyword: '', sourceId: config.id, provider: 'wy' };
    },

    async resolveUrl(raw, { allowToggleSource = true } = {}) {
      const input = parseResolveInput(raw);
      await ensure();
      const original = pickSource(state, input.track, input.sourceId).config;
      const active = state.sources.find(item => item.config.id === state.activeSourceId)?.config;
      // LX 曲库元数据属于音乐平台，换脚本后旧队列、收藏与历史也应使用当前脚本。
      // 显式指定音源以及独立 JSON 源仍严格按原来源解析。
      const fromLx = original.kind === 'lx' && (input.track.sourceId === original.id ||
        (/^lx-[0-9a-f]{12}$/.test(input.track.sourceId) && input.track.raw?.source === input.track.provider));
      const followActive = !input.sourceId && fromLx && active?.kind === 'lx';
      const config = followActive ? active : original;
      const provider = input.track.provider || config.providers[0]?.id || '';
      if (!followActive && input.track.sourceId && input.track.sourceId !== config.id) {
        throw new UpstreamError('歌曲不属于当前音源，请在原音源下播放');
      }
      const requested = input.quality || state.settings.quality;
      let quality, resolved, cacheEntry;
      let cached = false;
      if (config.kind === 'lx') {
        if (!LX_SEARCH_PROVIDERS.includes(provider)) throw new UpstreamError('不支持平台：' + provider);
        const result = await playback.resolve(config, { ...input.track, provider }, requested, { refresh: input.refresh, allowToggleSource });
        cacheEntry = result.entry;
        cached = result.cached;
        quality = cacheEntry.quality;
        resolved = { url: cacheEntry.url, headers: {} };
      } else {
        quality = pickQuality(requested, config.qualitys);
        const vars = { ...input.track, ...(input.track.raw ?? {}), track: input.track, provider: input.track.provider || config.providers[0].id, quality, br: bitrateFor(config, quality) };
        const { url, options } = await requestFor(config, 'url', vars);
        const data = await upstreamJson(fetchImpl, url, options);
        let media = data;
        if (config.url.result) media = resolveValue(config.url.result, itemContext(data, vars)).trim();
        if (typeof media !== 'string' || !/^https?:\/\//i.test(media)) throw new UpstreamError('音源未返回可播放的地址');
        let parsed;
        try { parsed = new URL(media); } catch { throw new UpstreamError('音源返回的播放地址无效'); }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new UpstreamError('音源返回的播放地址协议不受支持');
        const mediaHeaders = config.url.mediaHeaders ? renderDeep(config.url.mediaHeaders, vars) : {};
        resolved = { url: parsed.toString(), headers: mediaHeaders };
      }
      const id = randomBytes(24).toString('base64url');
      const expiry = now();
      for (const [key, ticket] of tickets) if (ticket.expiresAt <= expiry) tickets.delete(key);
      while (tickets.size >= MAX_TICKETS) tickets.delete(tickets.keys().next().value);
      tickets.set(id, { url: resolved.url, headers: resolved.headers, cacheEntry, expiresAt: expiry + streamTtlMs });
      return { url: `${STREAM_PREFIX}${id}`, quality, proxied: true, ...(cacheEntry ? { provider: cacheEntry.provider, cached } : {}) };
    },

    async lyric(raw) {
      const input = parseResolveInput(raw);
      await ensure();
      let entry;
      try { entry = pickSource(state, input.track, input.sourceId); }
      catch (error) { return { lyric: null, error: error.message }; }
      const config = entry.config;
      if (config.kind === 'lx') {
        const raw = input.track.raw && Object.keys(input.track.raw).length > 0 ? input.track.raw : null;
        if (!raw) return { lyric: null, error: '歌曲缺少音源附加信息，请重新搜索后再播放' };
        const provider = input.track.provider || config.providers[0]?.id || '';
        const mediaOptions = { fetchImpl, timeoutMs, signal: input.signal };
        const coverTask = input.track.cover
          ? Promise.resolve(input.track.cover)
          : fetchLxCover(provider, raw, mediaOptions).catch(() => '');
        const [coverResult, lyricResult] = await Promise.allSettled([
          coverTask,
          fetchLxLyric(provider, raw, mediaOptions),
        ]);
        const cover = coverResult.status === 'fulfilled' && typeof coverResult.value === 'string'
          ? coverResult.value.slice(0, 2000)
          : '';
        const withCover = cover ? { cover } : {};
        if (lyricResult.status === 'fulfilled' && lyricResult.value) {
          return { lyric: String(lyricResult.value).slice(0, 200000), ...withCover };
        }
        const reason = lyricResult.status === 'rejected' && lyricResult.reason?.message
          ? lyricResult.reason.message
          : '该歌曲暂无歌词';
        return { lyric: null, ...withCover, error: `歌词加载失败：${reason}` };
      }
      if (!config.lyric) return { lyric: null, error: '该音源未配置歌词接口' };
      try {
        const quality = pickQuality(input.quality || state.settings.quality, config.qualitys);
        const vars = { ...input.track, ...(input.track.raw ?? {}), track: input.track, provider: input.track.provider || config.providers[0].id, quality, br: bitrateFor(config, quality) };
        const { url, options } = await requestFor(config, 'lyric', vars);
        const data = await upstreamJson(fetchImpl, url, options);
        let text = data;
        if (config.lyric.result) text = resolveValue(config.lyric.result, itemContext(data, vars));
        if (typeof text !== 'string' || !text.trim()) return { lyric: null, error: '该歌曲暂无歌词' };
        return { lyric: text.slice(0, 200000) };
      } catch (error) {
        return { lyric: null, error: error instanceof UpstreamError ? error.message : '歌词获取失败' };
      }
    },

    /** 用一次性解析得到的票据代理音频流；票据只允许访问 resolveUrl 刚解析出的地址。 */
    async proxy(ticketId, { range, signal } = {}) {
      const ticket = tickets.get(ticketId);
      if (!ticket || ticket.expiresAt <= now()) {
        if (ticket) tickets.delete(ticketId);
        return { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: '播放凭证已失效，请重新点击播放。' };
      }
      const headers = { Accept: '*/*', 'User-Agent': 'AudioCinema/0.1 (DeepSeek Harness plugin)', ...ticket.headers };
      if (!Object.keys(headers).some((key) => key.toLowerCase() === 'user-agent')) headers['User-Agent'] = 'AudioCinema/0.1 (DeepSeek Harness plugin)';
      if (range) headers.Range = range;
      let upstream;
      try {
        upstream = await fetchImpl(ticket.url, { method: 'GET', headers, redirect: 'follow', signal });
      } catch (error) {
        if (signal?.aborted) return null;
        playback.invalidate(ticket.cacheEntry);
        return { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: '音频上游连接失败，请稍后重试。' };
      }
      if (!upstream.ok && upstream.status !== 206) {
        await upstream.body?.cancel?.().catch(() => {});
        if (upstream.status === 416) {
          const contentRange = upstream.headers.get('content-range');
          const out = { 'Content-Type': 'text/plain; charset=utf-8' };
          if (contentRange) out['Content-Range'] = contentRange;
          return { status: 416, headers: out, body: '请求的音频范围无效。' };
        }
        playback.invalidate(ticket.cacheEntry);
        return { status: upstream.status === 404 ? 404 : 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: upstream.status === 404 ? '音频资源不存在或已下架。' : `音频上游返回 HTTP ${upstream.status}。` };
      }
      const out = { 'Content-Type': upstream.headers.get('content-type') || 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
      for (const name of ['content-length', 'content-range', 'last-modified', 'etag']) {
        const value = upstream.headers.get(name);
        if (value) out[name.replace(/(^|-)([a-z])/g, (_, dash, ch) => dash + ch.toUpperCase())] = value;
      }
      return { status: upstream.status, headers: out, body: upstream.body };
    },

    /** 逻辑音源名（便于诊断）。 */
    describe() {
      return state ? state.sources.map((entry) => ({ id: entry.config.id, name: entry.config.name })) : [];
    },

    /** 终止所有音源脚本 Worker 并清空流票据（插件卸载/进程退出时调用）。 */
    dispose() {
      lxManager.dispose();
      playback.clear();
      tickets.clear();
    },
  };
}
