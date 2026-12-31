// T1 JSON 适配器：苹果 CMS V10 风格的 JSON 采集接口（?ac=list 分类 / ?ac=videolist&wd= 搜索 / ?ac=detail&ids= 详情）。
// 请求参数与回退顺序按 zyfun 公开的 T1 适配器行为做了兼容（独立实现，未拷贝其代码）。
import { fetchCms, buildApiUrl, cleanText, resolveMediaUrl, splitPlayLines, shortText } from '../cms.mjs';

export const TYPE = 1;
export const LABEL = 'T1 JSON';

function parseJson(text) {
  const cleaned = String(text ?? '').replace(/^\uFEFF/, '').trim();
  try {
    const data = JSON.parse(cleaned);
    if (data && typeof data === 'object') return data;
  } catch {
    // 有些站点会在 JSON 前输出空白或版权注释，退一步截取第一个 { 到最后一个 }
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const data = JSON.parse(cleaned.slice(start, end + 1));
      if (data && typeof data === 'object') return data;
    } catch { /* 下面统一报错 */ }
  }
  throw new Error('站点返回的内容不是合法 JSON，可能该地址不是 T1 接口');
}

async function request(site, params, opts) {
  const url = buildApiUrl(site.api, params);
  const result = await fetchCms(url, opts);
  return { data: parseJson(result.text), base: result.url || url };
}

function failureMessage(data) {
  if (data && (data.code === 0 || data.code === '0' || data.code === false) && typeof data.msg === 'string') {
    return data.msg.trim() || '站点接口返回失败';
  }
  return '';
}

function normalizeItem(raw, base) {
  const id = raw?.vod_id ?? raw?.id;
  const name = shortText(String(raw?.vod_name ?? raw?.name ?? ''), 120);
  if (id === undefined || id === null || id === '' || !name) return null;
  const year = shortText(String(raw?.vod_year ?? ''), 4);
  return {
    id: String(id).slice(0, 120),
    name,
    poster: resolveMediaUrl(raw?.vod_pic ?? raw?.pic, base),
    remarks: shortText(String(raw?.vod_remarks ?? raw?.note ?? ''), 30),
    year: /^\d{4}$/.test(year) && year !== '0000' ? year : '',
    category: shortText(String(raw?.type_name ?? raw?.type ?? ''), 30),
  };
}

async function requestHome(site, opts) {
  try { return await request(site, { ac: 'class' }, opts); }
  catch { return request(site, {}, opts); }
}

export async function homeSite(site, opts = {}) {
  const response = await requestHome(site, opts);
  return { categories: parseCategories(response.data), firstPage: await homeVideos(site, 1, opts, response) };
}

export async function listCategories(site, opts = {}) {
  return parseCategories((await requestHome(site, opts)).data);
}

function parseCategories(data) {
  const classes = Array.isArray(data?.class) ? data.class : [];
  const out = [];
  for (const entry of classes) {
    if (!entry || typeof entry !== 'object') continue;
    const name = shortText(String(entry.type_name ?? entry.name ?? ''), 30);
    if (!name) continue;
    out.push({ id: String(entry.type_id ?? entry.id ?? ''), name, parent: String(entry.type_pid ?? '0') });
    if (out.length >= 60) break;
  }
  return out;
}

/** zyfun 的 homeVod：用 ac=class 返回的 list 当推荐/最新列表；列表缺海报时用 ac=detail 批量补全。 */
async function homeVideos(site, page, opts, response) {
  const result = response ?? await (page > 1 ? request(site, { ac: 'class', pg: page }, opts) : requestHome(site, opts));
  let { data, base } = result;
  let list = Array.isArray(data?.list) ? data.list : [];
  if (list.length && !list[0]?.vod_pic) {
    const ids = list.map((v) => String(v.vod_id ?? v.id ?? '')).filter(Boolean).join(',');
    if (ids) {
      try {
        const { data: detailData } = await request(site, { ac: 'detail', ids }, opts);
        const detailList = Array.isArray(detailData?.list) ? detailData.list : [];
        if (detailList.length) list = detailList;
      } catch { /* 海报补全失败不影响列表展示 */ }
    }
  }
  const items = [];
  for (const raw of list) {
    const item = normalizeItem(raw, base);
    if (item) items.push(item);
    if (items.length >= 60) break;
  }
  if (!items.length) {
    const message = failureMessage(data);
    if (message) throw new Error(message);
    return { items: [], page, hasMore: false, total: 0 };
  }
  const pageCount = Number(data?.pagecount ?? data?.page_count ?? page);
  const hasMore = Number.isFinite(pageCount) ? page < pageCount && items.length > 0 : list.length >= 20;
  const total = Number(data?.total ?? 0);
  return { items, page: Number(data?.page) || page, hasMore, total: Number.isFinite(total) && total > 0 ? total : items.length };
}

export async function searchSite(site, keyword, page, opts = {}) {
  const { data, base } = await request(site, { ac: 'videolist', wd: keyword, pg: page }, opts);
  const list = Array.isArray(data?.list) ? data.list : [];
  if (!list.length) {
    const message = failureMessage(data);
    if (message && !/没有|空|未找到|暂无|找不到/.test(message) && /error|失败|错误|异常/i.test(message)) throw new Error(message);
    return { items: [], page, hasMore: false, total: 0 };
  }
  const items = [];
  for (const raw of list) {
    const item = normalizeItem(raw, base);
    if (item) items.push(item);
    if (items.length >= 60) break;
  }
  // zyfun 的 T1 适配器会在列表缺少 vod_pic 时，用 ids 批量取详情补全封面。
  const missing = items.filter((item) => !item.poster).map((item) => item.id);
  if (missing.length > 0) {
    try {
      const { data: detailData, base: detailBase } = await request(site, { ac: 'detail', ids: missing.slice(0, 30).join(',') }, opts);
      for (const row of Array.isArray(detailData?.list) ? detailData.list : []) {
        const filled = normalizeItem(row, detailBase);
        if (!filled?.poster) continue;
        const target = items.find((item) => item.id === filled.id);
        if (target && !target.poster) target.poster = filled.poster;
      }
    } catch { /* 封面补全失败不影响搜索结果 */ }
  }
  const pageCount = Number(data?.pagecount ?? data?.page_count ?? page);
  const hasMore = Number.isFinite(pageCount) ? page < pageCount && items.length > 0 : list.length >= 20;
  const total = Number(data?.total ?? 0);
  return { items, page, hasMore, total: Number.isFinite(total) && total > 0 ? total : items.length };
}

/** 分类浏览 / 最近更新：ac=videolist[&t=分类][&pg=页码]。 */
export async function browseSite(site, input = {}, opts = {}) {
  const page = Math.max(1, Number(input.page) || 1);
  const categoryId = String(input.categoryId ?? '').trim();
  // 与 zyfun 一致：未指定分类（推荐）走 homeVod，指定分类走 ac=videolist&t=&pg=。
  if (!categoryId) return homeVideos(site, page, opts);
  const { data, base } = await request(site, { ac: 'videolist', t: categoryId, pg: page }, opts);
  const list = Array.isArray(data?.list) ? data.list : [];
  if (!list.length) {
    const message = failureMessage(data);
    if (message) throw new Error(message);
    return { items: [], page, hasMore: false, total: 0 };
  }
  const items = [];
  for (const raw of list) {
    const item = normalizeItem(raw, base);
    if (item) items.push(item);
    if (items.length >= 60) break;
  }
  const pageCount = Number(data?.pagecount ?? data?.page_count ?? page);
  const hasMore = Number.isFinite(pageCount) ? page < pageCount && items.length > 0 : list.length >= 20;
  const total = Number(data?.total ?? 0);
  return { items, page: Number(data?.page) || page, hasMore, total: Number.isFinite(total) && total > 0 ? total : items.length };
}

function normalizeDetail(raw, base, fallbackId, rawTokens) {
  const id = raw?.vod_id ?? raw?.id ?? fallbackId;
  const name = shortText(String(raw?.vod_name ?? raw?.name ?? ''), 120);
  if (!name) throw new Error('站点未返回该影片的详情');
  const year = shortText(String(raw?.vod_year ?? ''), 4);
  return {
    id: String(id).slice(0, 120),
    name,
    poster: resolveMediaUrl(raw?.vod_pic ?? raw?.pic, base),
    year: /^\d{4}$/.test(year) && year !== '0000' ? year : '',
    category: shortText(String(raw?.type_name ?? raw?.type ?? ''), 30),
    remarks: shortText(String(raw?.vod_remarks ?? raw?.note ?? ''), 30),
    summary: cleanText(raw?.vod_content ?? raw?.vod_blurb ?? raw?.des ?? '', 900),
    lines: splitPlayLines(raw?.vod_play_from ?? '', raw?.vod_play_url ?? '', base, { rawTokens }),
  };
}

export async function detailSite(site, videoId, opts = {}) {
  // zyfun 用 ac=detail&ids= 取详情；少数老站点只认 videolist，失败再回退。
  let { data, base } = await request(site, { ac: 'detail', ids: videoId }, opts);
  let raw = Array.isArray(data?.list) ? data.list[0] : null;
  if (!raw) {
    ({ data, base } = await request(site, { ac: 'videolist', ids: videoId }, opts));
    raw = Array.isArray(data?.list) ? data.list[0] : null;
  }
  if (!raw) {
    const message = failureMessage(data);
    throw new Error(message ? `站点未返回该影片的详情：${message}` : '站点未返回该影片的详情');
  }
  return normalizeDetail(raw, base, videoId, !!site.playUrl);
}
