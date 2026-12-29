// 音源配置（audiocinema-source v1）的校验与归一化。纯 JS，Host 与浏览器共用。
import { QUALITYS } from './protocol.mjs';

export const SOURCE_FORMAT = 'audiocinema-source';
export const SOURCE_VERSION = 1;
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,47}$/;
const FORBIDDEN_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding', 'upgrade', 'expect', 'keep-alive', 'te', 'trailer', 'cookie']);
const METHODS = ['GET', 'POST'];

function fail(message) {
  throw new Error(message);
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanString(value, field, { min = 0, max = 300 } = {}) {
  if (typeof value !== 'string') fail(`${field}必须是字符串`);
  const trimmed = value.trim();
  if (trimmed.length < min) fail(`${field}不能为空`);
  if (trimmed.length > max) fail(`${field}过长（上限 ${max} 字符）`);
  return trimmed;
}

function cleanHeaders(value, field) {
  if (value === undefined || value === null) return {};
  if (!isObject(value)) fail(`${field}必须是键值对象`);
  const entries = Object.entries(value);
  if (entries.length > 40) fail(`${field}条目过多`);
  const out = {};
  for (const [name, raw] of entries) {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(name)) fail(`${field}包含非法请求头名：${name}`);
    if (FORBIDDEN_HEADERS.has(name.toLowerCase())) fail(`${field}不允许设置请求头：${name}`);
    if (typeof raw !== 'string' || raw.length > 2048 || /[\r\n]/.test(raw)) fail(`${field}.${name}值无效`);
    out[name] = raw;
  }
  return out;
}

function cleanUrlTemplate(value, field) {
  const url = cleanString(value, field, { min: 1, max: 2048 });
  if (!/^https?:\/\//i.test(url)) fail(`${field}必须以 http:// 或 https:// 开头`);
  return url;
}

function cleanBody(value, field) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') {
    if (value.length > 8192) fail(`${field}过大`);
    return value;
  }
  if (!isObject(value)) fail(`${field}必须是对象或字符串`);
  const size = JSON.stringify(value).length;
  if (size > 8192) fail(`${field}过大`);
  return value;
}

function cleanQuery(def, field, { list = false } = {}) {
  if (!isObject(def)) fail(`${field}必须是对象`);
  const out = {};
  if (def.method !== undefined) {
    const method = cleanString(def.method, `${field}.method`).toUpperCase();
    if (!METHODS.includes(method)) fail(`${field}.method 仅支持 GET 或 POST`);
    out.method = method;
  }
  out.url = cleanUrlTemplate(def.url, `${field}.url`);
  out.headers = cleanHeaders(def.headers, `${field}.headers`);
  out.body = cleanBody(def.body, `${field}.body`);
  if (list) {
    out.list = cleanString(def.list, `${field}.list`, { min: 1, max: 200 });
    if (!isObject(def.map)) fail(`${field}.map 必须是对象`);
    out.map = {
      id: cleanString(def.map.id, `${field}.map.id`, { min: 1, max: 200 }),
      title: cleanString(def.map.title, `${field}.map.title`, { min: 1, max: 200 }),
      artist: def.map.artist ? cleanString(def.map.artist, `${field}.map.artist`, { max: 200 }) : undefined,
      album: def.map.album ? cleanString(def.map.album, `${field}.map.album`, { max: 200 }) : undefined,
      cover: def.map.cover ? cleanString(def.map.cover, `${field}.map.cover`, { max: 200 }) : undefined,
      duration: def.map.duration ? cleanString(def.map.duration, `${field}.map.duration`, { max: 200 }) : undefined,
    };
    if (def.hasMore !== undefined) {
      if (typeof def.hasMore !== 'boolean') fail(`${field}.hasMore 必须是布尔值`);
      out.hasMore = def.hasMore;
    }
  } else {
    if (def.result !== undefined) out.result = cleanString(def.result, `${field}.result`, { max: 400 });
    if (def.mediaHeaders !== undefined) out.mediaHeaders = cleanHeaders(def.mediaHeaders, `${field}.mediaHeaders`);
  }
  return out;
}

/** 校验并返回仅含已知字段的规范化配置；不合法时抛出带中文说明的 Error。 */
export function validateSourceConfig(input) {
  if (!isObject(input)) fail('音源配置必须是 JSON 对象');
  if (input.format !== SOURCE_FORMAT) fail(`format 必须为 "${SOURCE_FORMAT}"`);
  if (input.version !== SOURCE_VERSION) fail(`仅支持配置版本 ${SOURCE_VERSION}`);
  if (typeof input.id !== 'string' || !ID_PATTERN.test(input.id)) fail('id 只能包含小写字母、数字、点、下划线和连字符');
  if (input.id.startsWith('builtin')) fail('id 不能以 builtin 开头（该前缀已预留）');
  const config = {
    format: SOURCE_FORMAT,
    version: SOURCE_VERSION,
    id: input.id,
    name: cleanString(input.name, 'name', { min: 1, max: 60 }),
    description: input.description !== undefined ? cleanString(input.description, 'description', { max: 300 }) : '',
    author: input.author !== undefined ? cleanString(input.author, 'author', { max: 60 }) : '',
    homepage: input.homepage !== undefined && input.homepage !== '' ? cleanUrlTemplate(input.homepage, 'homepage') : '',
  };
  if (!Array.isArray(input.providers) || input.providers.length === 0 || input.providers.length > 24) fail('providers 需为 1–24 个平台');
  const providerIds = new Set();
  config.providers = input.providers.map((provider, index) => {
    if (!isObject(provider)) fail(`providers[${index}] 必须是对象`);
    const id = cleanString(provider.id, `providers[${index}].id`, { min: 1, max: 32 });
    if (!/^[A-Za-z0-9_-]+$/.test(id)) fail(`providers[${index}].id 含非法字符`);
    if (providerIds.has(id)) fail(`providers 中 id 重复：${id}`);
    providerIds.add(id);
    return { id, name: cleanString(provider.name ?? id, `providers[${index}].name`, { min: 1, max: 40 }) };
  });
  if (!Array.isArray(input.qualitys)) fail('qualitys 必须是数组');
  const qualitys = [...new Set(input.qualitys)];
  if (qualitys.length === 0) fail('qualitys 至少列出一种音质');
  for (const quality of qualitys) if (!QUALITYS.includes(quality)) fail(`不支持的音质：${quality}`);
  config.qualitys = qualitys;
  if (input.qualityMap !== undefined) {
    if (!isObject(input.qualityMap)) fail('qualityMap 必须是对象');
    const qualityMap = {};
    for (const [key, value] of Object.entries(input.qualityMap)) {
      if (!QUALITYS.includes(key)) fail(`qualityMap 含未知音质：${key}`);
      if (!(typeof value === 'number' && Number.isFinite(value) && value > 0) && !(typeof value === 'string' && value.length <= 32)) fail(`qualityMap.${key} 必须是数字或短字符串`);
      qualityMap[key] = value;
    }
    config.qualityMap = qualityMap;
  }
  config.search = cleanQuery(input.search, 'search', { list: true });
  config.url = cleanQuery(input.url, 'url');
  if (input.pic !== undefined && input.pic !== null) config.pic = cleanQuery(input.pic, 'pic');
  if (input.lyric !== undefined && input.lyric !== null) config.lyric = cleanQuery(input.lyric, 'lyric');
  return config;
}

/** 解析用户粘贴的文本：支持单个对象、对象数组，或 ["URL", {选项}] 形式（如部分 LX 音源分享文件）。 */
export function parseSourceText(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    fail('配置不是合法的 JSON 文本');
  }
  let candidates = data;
  if (isObject(data)) candidates = [data];
  if (Array.isArray(data) && typeof data[0] === 'string' && /^https?:\/\//i.test(data[0])) {
    fail('这是外部脚本/远程音源链接，请直接填写其中的地址，或粘贴完整的 audiocinema-source 配置');
  }
  if (!Array.isArray(candidates) || candidates.length === 0) fail('配置内容为空');
  if (candidates.length > 20) fail('一次最多导入 20 个音源');
  return candidates.map((item) => validateSourceConfig(item));
}
