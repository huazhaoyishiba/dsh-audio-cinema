// 落雪音乐自定义源宿主（独立 Worker）。在 vm 上下文里运行用户导入的播放地址解析脚本，
// 只暴露落雪 preload 的 lx 接口；脚本自身发起的网络请求转交主线程执行（走同一 fetch 边界）。
// lx 事件 / request 语义对齐 lx-music-desktop 2.x（Apache-2.0）的 userApi/renderer/preload.js。
import { AsyncLocalStorage } from 'node:async_hooks';
import { parentPort } from 'node:worker_threads';
import vm from 'node:vm';
import nodeCrypto from 'node:crypto';
import zlib from 'node:zlib';

if (!parentPort) throw new Error('lx-worker must run as a worker thread');
const port = parentPort;

const EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' };
const eventNames = Object.values(EVENT_NAMES);

let sandbox = null;
let lx = null;
let requestHandler = null;
let scriptInfo = {};
let initedPosted = false;
let alertPosted = false;
let initialized = false;
let httpSeq = 0;
const httpPending = new Map();
// 并发的歌曲请求可能共享一个 Worker，HTTP 状态必须归属到发起请求的那次调用。
const invocation = new AsyncLocalStorage();

function errorText(error, max = 600) {
  let text;
  if (typeof error === 'string') text = error;
  else if (error && typeof error.message === 'string') text = error.message;
  else {
    try { text = String(error); } catch { text = '未知错误'; }
  }
  return text.slice(0, max);
}

function post(message) {
  try { port.postMessage(message); return true; } catch { return false; }
}

function postInitError(error) {
  if (initedPosted) return;
  initedPosted = true;
  post({ type: 'init-error', message: errorText(error, 1000) });
}

// 只允许结构化、可克隆的 inited 数据穿过线程边界。
function sanitizeInit(data) {
  const out = { sources: {} };
  if (!data || typeof data !== 'object') return out;
  if (typeof data.message === 'string') out.message = data.message.slice(0, 500);
  if (typeof data.log === 'string') out.log = data.log.slice(0, 500);
  const sources = data.sources;
  if (!sources || typeof sources !== 'object') return out;
  for (const key of ['kw', 'kg', 'tx', 'wy', 'mg', 'xm', 'local']) {
    const source = sources[key];
    if (!source || typeof source !== 'object') continue;
    out.sources[key] = {
      type: typeof source.type === 'string' ? source.type.slice(0, 30) : '',
      actions: Array.isArray(source.actions) ? source.actions.filter((item) => typeof item === 'string').slice(0, 12) : [],
      qualitys: Array.isArray(source.qualitys) ? source.qualitys.filter((item) => typeof item === 'string').slice(0, 30) : [],
    };
  }
  return out;
}

function makeConsole() {
  const pass = (...args) => { try { console.error('[lx]', ...args.map((item) => (typeof item === 'string' ? item : errorText(item, 300)))); } catch { /* 日志失败不影响脚本 */ } };
  return {
    log() {}, info() {}, debug() {}, trace() {}, dir() {}, table() {}, group() {}, groupEnd() {}, groupCollapsed() {},
    time() {}, timeEnd() {}, timeLog() {}, count() {}, countReset() {}, clear() {}, assert() {},
    warn: pass,
    error: pass,
  };
}

// lx.request 在主线程执行；这里只负责构造/回收回调。
function lxRequest(url, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  if (!options || typeof options !== 'object') options = {};
  if (typeof callback !== 'function') callback = () => {};
  let settled = false;
  let timer = null;
  const id = ++httpSeq;
  const timeout = typeof options.timeout === 'number' && options.timeout > 0 ? Math.min(options.timeout, 60000) : 60000;

  const finish = AsyncLocalStorage.bind((error, data) => {
    if (settled) return;
    settled = true;
    if (timer) { clearTimeout(timer); timer = null; }
    httpPending.delete(id);
    if (error) {
      try { callback.call(lx, error, null, null); } catch (callbackError) { postInitError(callbackError); }
      return;
    }
    const context = invocation.getStore();
    if (context && data.statusCode >= 400 && context.status !== 429) context.status = data.statusCode;
    let body = data.text;
    try { body = JSON.parse(data.text); } catch { /* 保留原始文本 */ }
    const resp = {
      statusCode: data.statusCode,
      statusMessage: data.statusMessage,
      headers: data.headers,
      bytes: data.bytes,
      raw: data.text,
      body,
    };
    try { callback.call(lx, null, resp, body); } catch (callbackError) { postInitError(callbackError); }
  });

  httpPending.set(id, finish);
  // 主线程负责真正的超时；这里晚 400ms 兜底，防止消息丢失后回调永不触发。
  timer = setTimeout(() => {
    if (settled) return;
    post({ type: 'http-abort', id });
    const error = new Error('Request timed out');
    error.code = 'ESOCKETTIMEDOUT';
    finish(error);
  }, timeout + 400);

  try {
    post({
      type: 'http',
      id,
      url: String(url),
      options: {
        method: options.method,
        timeout,
        headers: options.headers,
        body: options.body,
        form: options.form,
        formData: options.formData,
        follow_max: options.follow_max,
      },
    });
  } catch (error) {
    finish(error instanceof Error ? error : new Error(errorText(error)));
  }

  return () => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    httpPending.delete(id);
    post({ type: 'http-abort', id });
  };
}

function buildLx() {
  return {
    EVENT_NAMES,
    env: 'desktop',
    version: '2.0.0',
    currentScriptInfo: {
      name: scriptInfo.name ?? '',
      description: scriptInfo.description ?? '',
      version: scriptInfo.version ?? '',
      author: scriptInfo.author ?? '',
      homepage: scriptInfo.homepage ?? '',
      rawScript: scriptInfo.rawScript ?? '',
    },
    send(eventName, data) {
      return new Promise((resolve, reject) => {
        if (!eventNames.includes(eventName)) { reject(new Error(`The event is not supported: ${eventName}`)); return; }
        if (eventName === EVENT_NAMES.inited) {
          if (initedPosted) { reject(new Error('Script is inited')); return; }
          initedPosted = true;
          let payload;
          try { payload = sanitizeInit(data); } catch (error) { post({ type: 'init-error', message: errorText(error, 1000) }); reject(error); return; }
          post({ type: 'inited', data: payload });
          resolve();
          return;
        }
        if (eventName === EVENT_NAMES.updateAlert) {
          if (alertPosted) { reject(new Error('The update alert can only be called once.')); return; }
          alertPosted = true;
          if (!data || typeof data !== 'object' || typeof data.log !== 'string') { reject(new Error('log is required.')); return; }
          // 插件内不弹脚本更新提示，只静默接受。
          resolve();
          return;
        }
        reject(new Error(`Unknown event name: ${eventName}`));
      });
    },
    on(eventName, handler) {
      if (!eventNames.includes(eventName)) return Promise.reject(new Error(`The event is not supported: ${eventName}`));
      if (eventName === EVENT_NAMES.request) requestHandler = handler;
      else return Promise.reject(new Error(`The event is not supported: ${eventName}`));
      return Promise.resolve();
    },
    request: lxRequest,
    utils: {
      crypto: {
        aesEncrypt(buffer, mode, key, iv) {
          const cipher = nodeCrypto.createCipheriv(mode, key, iv);
          return Buffer.concat([cipher.update(buffer), cipher.final()]);
        },
        rsaEncrypt(buffer, key) {
          buffer = Buffer.concat([Buffer.alloc(128 - buffer.length), buffer]);
          return nodeCrypto.publicEncrypt({ key, padding: nodeCrypto.constants.RSA_NO_PADDING }, buffer);
        },
        randomBytes(size) { return nodeCrypto.randomBytes(size); },
        md5(str) { return nodeCrypto.createHash('md5').update(str).digest('hex'); },
      },
      buffer: {
        from(...args) { return Buffer.from(...args); },
        bufToString(buf, format) { return Buffer.from(buf, 'binary').toString(format); },
      },
      zlib: {
        inflate(buf) { return new Promise((resolve, reject) => zlib.inflate(buf, (err, data) => (err ? reject(new Error(err.message)) : resolve(data)))); },
        deflate(data) { return new Promise((resolve, reject) => zlib.deflate(data, (err, buf) => (err ? reject(new Error(err.message)) : resolve(buf)))); },
      },
    },
  };
}

function start(message) {
  if (initialized) return;
  initialized = true;
  scriptInfo = message.info && typeof message.info === 'object' ? message.info : {};
  lx = buildLx();

  const wrapTimer = (fn) => (callback, ms, ...args) => {
    if (typeof callback !== 'function') return undefined;
    return fn(() => { try { callback(...args); } catch (error) { postInitError(error); } }, ms);
  };
  const rawSetTimeout = setTimeout;
  const rawSetInterval = setInterval;

  sandbox = {
    lx,
    console: makeConsole(),
    setTimeout: wrapTimer(rawSetTimeout),
    setInterval: wrapTimer(rawSetInterval),
    clearTimeout,
    clearInterval,
    setImmediate,
    clearImmediate,
    queueMicrotask,
    structuredClone,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    AbortController,
    AbortSignal,
    EventTarget,
    Event,
    performance,
    crypto: nodeCrypto.webcrypto,
    Buffer,
    fetch: (...args) => globalThis.fetch(...args),
  };
  // 部分脚本会探测浏览器环境；提供最小别名，不暴露 DOM / Node 宿主对象。
  sandbox.window = sandbox;
  sandbox.self = sandbox;

  process.on('uncaughtException', (error) => {
    if (!initedPosted) postInitError(error);
  });
  process.on('unhandledRejection', (error) => {
    if (!initedPosted) postInitError(error);
  });

  try {
    vm.createContext(sandbox, { name: 'lx-source' });
    const script = new vm.Script(String(scriptInfo.rawScript ?? message.script ?? ''), { filename: `${scriptInfo.name || 'lx-source'}.js` });
    script.runInContext(sandbox, { timeout: 8000 });
  } catch (error) {
    postInitError(error);
  }
}

async function handleInvoke(message) {
  const { id, payload } = message;
  const context = { status: 0 };
  try {
    if (typeof requestHandler !== 'function') throw new Error('Request event is not defined');
    const response = await invocation.run(context, () => requestHandler.call(lx, payload));
    if (payload?.action === 'musicUrl') {
      if (typeof response !== 'string' || response.length > 2048 || !/^https?:/.test(response)) throw new Error('返回的播放地址无效');
    }
    post({ type: 'result', id, ok: true, data: response });
  } catch (error) {
    post({ type: 'result', id, ok: false, status: context.status, error: errorText(error) });
  }
}

port.on('message', (message) => {
  if (!message || typeof message !== 'object') return;
  switch (message.type) {
    case 'init':
      start(message);
      break;
    case 'invoke':
      handleInvoke(message);
      break;
    case 'http-result': {
      const finish = httpPending.get(message.id);
      if (!finish) break;
      if (message.ok) finish(null, message.response);
      else {
        const error = new Error(message.error || '网络请求失败');
        if (message.code) error.code = message.code;
        finish(error);
      }
      break;
    }
    default:
      break;
  }
});
