// 音源配置使用的小型模板引擎：{{路径}}、{{路径|url}} 等过滤器。只读访问，不执行任意代码。

/** 按点路径取值；纯数字段可用于数组下标（如 artist.0.name）。空路径返回原值。 */
export function getPath(value, path) {
  if (path === undefined || path === null) return undefined;
  const text = String(path).trim();
  if (text === '') return value;
  let current = value;
  for (const rawSegment of text.split('.')) {
    const segment = rawSegment.trim();
    if (current === undefined || current === null) return undefined;
    if (/^\d+$/.test(segment)) current = Array.isArray(current) ? current[Number(segment)] : undefined;
    else current = typeof current === 'object' ? current[segment] : undefined;
  }
  return current;
}

/** 把任意字段值转成可读字符串；数组以 " / " 连接，对象取常见名称字段。 */
export function stringify(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(stringify).filter((item) => item !== '').join(' / ');
  if (typeof value === 'object') {
    for (const key of ['name', 'title', 'text', 'value', 'label', 'id']) {
      const candidate = value[key];
      if (typeof candidate === 'string' || typeof candidate === 'number') return String(candidate);
    }
  }
  return '';
}

const EXPRESSION = /\{\{\s*([^{}]+?)\s*\}\}/g;

/** 解析单个表达式：path 加可选过滤器（first、upper、lower、trim、url）。 */
export function evaluateExpression(expression, context) {
  const parts = String(expression).split('|').map((part) => part.trim());
  const path = parts.shift() ?? '';
  let value = getPath(context, path);
  let result = null;
  for (const filter of parts) {
    if (result === null) {
      if (filter === 'first') { value = Array.isArray(value) ? value[0] : value; continue; }
      result = stringify(value);
    }
    if (filter === 'url') result = encodeURIComponent(result);
    else if (filter === 'upper') result = result.toUpperCase();
    else if (filter === 'lower') result = result.toLowerCase();
    else if (filter === 'trim') result = result.trim();
  }
  return result === null ? stringify(value) : result;
}

export function hasTemplate(value) {
  return typeof value === 'string' && value.includes('{{');
}

export function renderTemplate(template, context) {
  if (typeof template !== 'string') return '';
  return template.replace(EXPRESSION, (_, expression) => evaluateExpression(expression, context));
}

/**
 * 取值说明（配置里的 map.* / list / result）：
 * - 不含 {{ }} 时按点路径从上下文取值（如 data.url、artist.0.name）；
 * - 含 {{ }} 时按模板渲染（如 "{{artist|first}} - {{title}}"）。
 */
export function resolveValue(spec, context) {
  if (typeof spec !== 'string') return '';
  if (spec.includes('{{')) return renderTemplate(spec, context);
  return stringify(getPath(context, spec));
}

/** 递归渲染 JSON 结构里的字符串模板（用于 POST body 与 headers）。 */
export function renderDeep(value, context, depth = 0) {
  if (depth > 12) throw new TypeError('音源配置嵌套过深');
  if (typeof value === 'string') return renderTemplate(value, context);
  if (Array.isArray(value)) return value.map((item) => renderDeep(item, context, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = renderDeep(item, context, depth + 1);
    return out;
  }
  return value;
}

/** 把音质标识换算为数字码率（配置 qualityMap 优先，否则取 quality 数字部分）。 */
export function bitrateFor(config, quality) {
  const mapped = config.qualityMap && Object.prototype.hasOwnProperty.call(config.qualityMap, quality) ? config.qualityMap[quality] : undefined;
  if (mapped !== undefined) return mapped;
  const parsed = parseInt(String(quality), 10);
  return Number.isFinite(parsed) ? parsed : String(quality);
}

/** 截断并清理原始歌曲对象，避免把任意巨大的上游响应带进持久化状态。 */
export function sanitizeRaw(item) {
  if (!item || typeof item !== 'object') return {};
  const MAX = 6000;
  try {
    const json = JSON.stringify(item);
    if (json.length <= MAX) return JSON.parse(json);
  } catch { /* 落入下面的浅拷贝 */ }
  const out = {};
  try {
    let count = 0;
    for (const [key, value] of Object.entries(item)) {
      if (count >= 48) break;
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
        out[key] = typeof value === 'string' ? value.slice(0, 300) : value;
        count += 1;
      }
    }
  } catch { /* 不可枚举的宿主对象直接忽略 */ }
  return out;
}

/** 解析时长字段：支持秒数（数字/数字串）、毫秒（>24h 的数值）、mm:ss 文本。 */
export function parseDuration(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value > 100000 ? Math.round(value / 1000) : Math.round(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) return parseDuration(parseFloat(trimmed));
    const match = /^(\d{1,3}):(\d{1,2})$/.exec(trimmed);
    if (match) return Number(match[1]) * 60 + Number(match[2]);
  }
  return 0;
}
