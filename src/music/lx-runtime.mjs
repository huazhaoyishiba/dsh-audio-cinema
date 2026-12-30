// 落雪音乐自定义源（LX user API）主线程运行时：
// 元数据解析 → 初始化校验 → 懒启动 Worker → musicUrl 调用；脚本里的 lx.request 也在这里走统一 fetchImpl。
import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { QUALITYS } from '../protocol.mjs';
import { readLimited, UpstreamError } from '../upstream.mjs';

// 平台展示名（别名）。内部 id 与上游请求地址一律保持 kw/kg/tx/wy/mg 不变，界面、提示与快照只读这里。
export const LX_PROVIDER_NAMES = {
  kw: '蜗牛音乐',
  kg: '枸杞音乐',
  tx: '秋叶音乐',
  wy: '云朵音乐',
  mg: '蜜糖音乐',
};
const PROVIDER_ORDER = Object.keys(LX_PROVIDER_NAMES);
const MAX_HTTP_BYTES = 30 * 1024 * 1024;
const WORKER_URL = new URL('./lx-worker.mjs', import.meta.url);

/** 判断导入文本是不是落雪音乐自定义源脚本（而不是 audiocinema JSON 配置）。 */
export function looksLikeLxScript(text) {
  if (typeof text !== 'string') return false;
  const source = text.replace(/^\uFEFF/, '').trim();
  if (!source || source.startsWith('{') || source.startsWith('[')) return false;
  if (source.startsWith('<')) return false;
  if (/globalThis\s*\[\s*['"]lx['"]\s*\]/.test(source)) return true;
  if (/globalThis\.lx\b/.test(source)) return true;
  if (/\blx\.(on|send|request|utils|currentScriptInfo)\b/.test(source)) return true;
  // 混淆脚本会把 globalThis 的访问拆开，这里用 @name + 典型事件名兜底。
  return /@name\s+/.test(source.slice(0, 4000)) && /EVENT_NAMES|musicUrl|'inited'|"inited"/.test(source);
}

function metaField(header, key) {
  const match = header.match(new RegExp(`@${key}\\s+([^\\r\\n]+)`));
  if (!match) return '';
  return match[1].replace(/\*\/\s*$/, '').replace(/\s*\*+\s*$/, '').trim();
}

/** 解析脚本顶部的 @name / @version / @author / @description / @homepage。 */
export function parseLxMeta(script, fallbackName = '') {
  const header = String(script ?? '').slice(0, 6000);
  const name = (metaField(header, 'name') || fallbackName || 'LX 音源').slice(0, 60);
  const homepageRaw = metaField(header, 'homepage');
  let homepage = '';
  if (/^https?:\/\/\S+$/i.test(homepageRaw) && homepageRaw.length <= 2000) {
    try { homepage = new URL(homepageRaw).toString(); } catch { homepage = ''; }
  }
  return {
    name,
    description: metaField(header, 'description').slice(0, 300) || '落雪音乐自定义源脚本（提供播放地址解析，曲库搜索由插件内置完成）',
    version: metaField(header, 'version').slice(0, 40),
    author: metaField(header, 'author').slice(0, 60),
    homepage,
  };
}

/** 由脚本来源生成稳定 ID：同一地址/同名作者再次导入会替换旧条目，而不是堆叠。 */
export function lxSourceId(originUrl, meta) {
  let key;
  if (originUrl) {
    try { const url = new URL(originUrl); url.hash = ''; key = url.toString(); } catch { key = String(originUrl); }
  } else key = `text|${meta.name}|${meta.author}`;
  return `lx-${createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
}

/** 把脚本转换为可持久化的轻量音源配置（不含脚本源码以外的运行时状态）。 */
export function buildLxConfig(script, meta, id, originUrl = '') {
  return {
    kind: 'lx',
    id,
    name: meta.name,
    description: meta.description,
    author: meta.author,
    homepage: meta.homepage,
    version: meta.version,
    script: String(script),
    providers: [],
    providerQualitys: {},
    qualitys: [],
    originUrl: originUrl || '',
  };
}

/** 校验脚本 inited 声明，只保留插件支持的平台与音质。 */
export function normalizeLxSources(data) {
  if (!data || typeof data !== 'object' || !data.sources || typeof data.sources !== 'object') return null;
  const providers = [];
  const providerQualitys = {};
  const all = new Set();
  for (const id of PROVIDER_ORDER) {
    const source = data.sources[id];
    if (!source || typeof source !== 'object' || source.type !== 'music') continue;
    if (!Array.isArray(source.actions) || !source.actions.includes('musicUrl')) continue;
    if (!Array.isArray(source.qualitys)) continue;
    const qualitys = QUALITYS.filter((quality) => source.qualitys.includes(quality));
    if (qualitys.length === 0) continue;
    providers.push({ id, name: LX_PROVIDER_NAMES[id] });
    providerQualitys[id] = qualitys;
    for (const quality of qualitys) all.add(quality);
  }
  if (providers.length === 0) return null;
  return { providers, providerQualitys, qualitys: QUALITYS.filter((quality) => all.has(quality)) };
}

function lxInfoFromConfig(config) {
  return {
    name: config.name ?? '',
    description: config.description ?? '',
    version: config.version ?? '',
    author: config.author ?? '',
    homepage: config.homepage ?? '',
    rawScript: config.script ?? '',
  };
}

function errorText(error, max = 500) {
  const text = typeof error === 'string' ? error : error?.message ?? '未知错误';
  return String(text).slice(0, max);
}

function hasHeader(headers, name) {
  const lower = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === lower);
}

function buildMultipart(formData) {
  const boundary = `----AudioCinema${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const chunks = [];
  for (const [name, raw] of Object.entries(formData)) {
    if (raw === undefined || raw === null) continue;
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${String(name).replace(/["\r\n]/g, '')}"\r\n\r\n`));
    if (raw instanceof Uint8Array) chunks.push(Buffer.from(raw));
    else if (typeof raw === 'object') chunks.push(Buffer.from(JSON.stringify(raw)));
    else chunks.push(Buffer.from(String(raw)));
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), boundary };
}

/** 按落雪 preload 的 needle 选项语义发起请求；返回纯文本，JSON 解析留给 Worker 侧对齐 resp.body。 */
async function performLxHttp(fetchImpl, url, options, signal) {
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('请求地址无效'); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('仅支持 http/https 请求');
  const method = String(options.method || 'get').toUpperCase();
  const headers = {};
  if (options.headers && typeof options.headers === 'object') {
    for (const [name, value] of Object.entries(options.headers)) {
      if (value !== undefined && value !== null) headers[String(name)] = String(value);
    }
  }
  let body;
  if (options.formData && typeof options.formData === 'object') {
    const built = buildMultipart(options.formData);
    body = built.payload;
    if (!hasHeader(headers, 'content-type')) headers['Content-Type'] = `multipart/form-data; boundary=${built.boundary}`;
  } else if (options.form && typeof options.form === 'object') {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries(options.form)) {
      if (value === undefined || value === null) continue;
      params.append(name, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
    body = params.toString();
    if (!hasHeader(headers, 'content-type')) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else if (options.body !== undefined && options.body !== null) {
    const raw = options.body;
    if (typeof raw === 'string') body = raw;
    else if (raw instanceof Uint8Array) body = raw;
    else if (raw instanceof ArrayBuffer) body = Buffer.from(raw);
    else if (typeof raw === 'object') {
      body = JSON.stringify(raw);
      if (!hasHeader(headers, 'content-type')) headers['Content-Type'] = 'application/json';
    } else body = String(raw);
  }
  if (method === 'GET' || method === 'HEAD') body = undefined;
  const response = await fetchImpl(parsed.toString(), { method, headers, body, redirect: options.follow_max === 0 ? 'manual' : 'follow', signal });
  let text;
  try { text = await readLimited(response, MAX_HTTP_BYTES); }
  catch (error) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error(error?.message === '响应体过大' ? '上游响应过大' : `读取上游响应失败：${error?.message ?? '未知错误'}`);
  }
  const outHeaders = {};
  try { for (const [name, value] of response.headers) outHeaders[name] = value; } catch { /* 测试替身可能没有 headers */ }
  return {
    statusCode: response.status,
    statusMessage: response.statusText ?? '',
    headers: outHeaders,
    bytes: Buffer.byteLength(text, 'utf8'),
    text,
  };
}

export class LxManager {
  constructor({ fetchImpl = globalThis.fetch, httpTimeoutMs = 60000, initTimeoutMs = 20000, requestTimeoutMs = 30000, workerUrl = WORKER_URL } = {}) {
    this.fetchImpl = fetchImpl;
    this.httpTimeoutMs = httpTimeoutMs;
    this.initTimeoutMs = initTimeoutMs;
    this.requestTimeoutMs = requestTimeoutMs;
    this.workerUrl = workerUrl;
    this.instances = new Map();
    this.seq = 0;
  }

  /** 创建一个已启动 init 握手的实例（尚未绑定音源 id）。调用方必须 await ready 或 terminate。 */
  create(script, info) {
    const worker = new Worker(this.workerUrl);
    const inst = {
      id: null,
      script,
      worker,
      pending: new Map(),
      http: new Map(),
      dead: false,
      disposed: false,
      gotInited: false,
      caps: null,
      lastError: '',
      resolveReady: null,
      rejectReady: null,
      readySettled: false,
    };
    inst.ready = new Promise((resolve, reject) => { inst.resolveReady = resolve; inst.rejectReady = reject; });
    inst.ready.catch(() => {});

    const initTimer = setTimeout(() => {
      this.#fail(inst, new Error('音源脚本初始化超时（脚本未调用 lx.send(inited)）'));
    }, this.initTimeoutMs);
    initTimer.unref?.();

    const settleReady = (fn, value) => {
      if (inst.readySettled) return;
      inst.readySettled = true;
      clearTimeout(initTimer);
      fn(value);
    };
    inst.settleReady = settleReady;

    worker.on('message', (message) => this.#onMessage(inst, message));
    worker.on('error', (error) => this.#fail(inst, new Error(`音源脚本运行出错：${errorText(error)}`)));
    worker.on('exit', (code) => {
      if (!inst.disposed) this.#fail(inst, new Error(`音源脚本进程已退出（代码 ${code}）`));
    });
    try {
      worker.postMessage({ type: 'init', script: String(script ?? ''), info: info ?? {} });
    } catch (error) {
      this.#fail(inst, new Error(`无法启动音源脚本：${errorText(error)}`));
    }
    return inst;
  }

  #onMessage(inst, message) {
    if (!message || typeof message !== 'object') return;
    switch (message.type) {
      case 'inited': {
        if (inst.gotInited) break;
        inst.gotInited = true;
        let caps = null;
        try { caps = normalizeLxSources(message.data); } catch { caps = null; }
        if (!caps) {
          const reason = message.data?.message || message.data?.log || '脚本未声明可用的音乐平台（需要 kw/kg/tx/wy/mg 的 musicUrl）';
          this.#fail(inst, new Error(`音源脚本初始化失败：${String(reason).slice(0, 300)}`));
          return;
        }
        inst.caps = caps;
        inst.settleReady(inst.resolveReady, caps);
        return;
      }
      case 'init-error': {
        const reason = String(message.message || '脚本执行出错').slice(0, 500);
        this.#fail(inst, new Error(`音源脚本初始化失败：${reason}`));
        return;
      }
      case 'alert':
        return;
      case 'result': {
        const pending = inst.pending.get(message.id);
        if (!pending) return;
        inst.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.ok) pending.resolve(message.data);
        else {
          const status = message.status || 0;
          const details = /^(?:undefined|null|\[object Object\])?$/.test(message.error) ? '' : message.error;
          const reason = [status && 'HTTP ' + status, details].filter(Boolean).join(' · ');
          pending.reject(new UpstreamError(reason || '音源脚本未提供错误详情', { status }));
        }
        return;
      }
      case 'http':
        this.#handleHttp(inst, message);
        return;
      case 'http-abort': {
        const controller = inst.http.get(message.id);
        if (controller) controller.abort();
        return;
      }
      default:
        return;
    }
  }

  #handleHttp(inst, message) {
    const controller = new AbortController();
    inst.http.set(message.id, controller);
    const timeout = Math.min(Math.max(Number(message.options?.timeout) || 60000, 1000), this.httpTimeoutMs);
    const timer = setTimeout(() => controller.abort(new Error('请求超时')), timeout);
    timer.unref?.();
    (async () => {
      try {
        const response = await performLxHttp(this.fetchImpl, message.url, message.options ?? {}, controller.signal);
        if (!inst.dead) inst.worker.postMessage({ type: 'http-result', id: message.id, ok: true, response });
      } catch (error) {
        if (!inst.dead) {
          const aborted = controller.signal.aborted;
          const reason = aborted && controller.signal.reason instanceof Error ? controller.signal.reason.message : errorText(error);
          inst.worker.postMessage({ type: 'http-result', id: message.id, ok: false, error: aborted ? (reason || '请求已取消') : reason, code: error?.code });
        }
      } finally {
        clearTimeout(timer);
        inst.http.delete(message.id);
      }
    })();
  }

  #fail(inst, error) {
    if (inst.dead) return;
    inst.dead = true;
    inst.lastError = errorText(error);
    inst.settleReady?.(inst.rejectReady, error);
    for (const pending of inst.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    inst.pending.clear();
    for (const controller of inst.http.values()) controller.abort();
    inst.http.clear();
    if (inst.id && this.instances.get(inst.id) === inst) this.instances.delete(inst.id);
    inst.worker.terminate().catch(() => {});
  }

  /** 挂载（或替换）某个音源 id 的实例；旧实例会被终止。 */
  install(id, inst) {
    if (inst.dead) throw new Error(inst.lastError || '音源脚本未就绪');
    const previous = this.instances.get(id);
    if (previous && previous !== inst) this.disposeInstance(previous);
    inst.id = id;
    this.instances.set(id, inst);
  }

  disposeInstance(inst) {
    if (!inst || inst.disposed) return;
    inst.disposed = true;
    if (inst.id && this.instances.get(inst.id) === inst) this.instances.delete(inst.id);
    const error = new Error('音源已停用');
    inst.settleReady(inst.rejectReady, error);
    for (const pending of inst.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    inst.pending.clear();
    for (const controller of inst.http.values()) controller.abort();
    inst.http.clear();
    inst.dead = true;
    inst.worker.terminate().catch(() => {});
  }

  remove(id) {
    const inst = this.instances.get(id);
    if (inst) this.disposeInstance(inst);
  }

  /** 懒启动：已有存活实例直接复用；否则按已保存的脚本/能力重新初始化。 */
  async ensure(config) {
    const existing = this.instances.get(config.id);
    if (existing && !existing.dead && existing.script === config.script) {
      await existing.ready;
      return existing;
    }
    // 先登记正在初始化的实例，避免并发解析两首歌曲时后启动的 Worker 终止前一个。
    const inst = this.create(config.script, lxInfoFromConfig(config));
    this.install(config.id, inst);
    await inst.ready;
    return inst;
  }

  async invoke(id, payload, timeoutMs = this.requestTimeoutMs) {
    const inst = this.instances.get(id);
    if (!inst || inst.dead) throw new Error('音源脚本未运行，请重新搜索或重新导入音源');
    await inst.ready;
    const requestId = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        inst.pending.delete(requestId);
        reject(new Error('音源脚本响应超时，请稍后重试'));
      }, timeoutMs);
      timer.unref?.();
      inst.pending.set(requestId, { resolve, reject, timer });
      try {
        inst.worker.postMessage({ type: 'invoke', id: requestId, payload });
      } catch (error) {
        clearTimeout(timer);
        inst.pending.delete(requestId);
        reject(new Error(`无法调用音源脚本：${errorText(error)}`));
      }
    });
  }

  dispose() {
    for (const inst of [...this.instances.values()]) this.disposeInstance(inst);
    this.instances.clear();
  }
}
