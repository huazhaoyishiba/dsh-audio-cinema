// T0 XML 适配器：苹果 CMS V8 风格的 XML 采集接口（<rss><list><video>…）。
// 请求约定与 zyfun 的 T0 适配器对齐：分类 ac=class、搜索 ac=list&wd=&pg=、详情 ac=detail&ids=；
// 个别站点只认旧参数（ac=list / ac=videolist），失败时自动回退。
import { fetchCms, buildApiUrl, cleanText, decodeEntities, resolveMediaUrl, splitPlayLines, shortText } from '../cms.mjs';

export const TYPE = 0;
export const LABEL = 'T0 XML';

function unwrap(raw) {
  const value = String(raw ?? '').trim();
  const cdata = value.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) return cdata[1];
  return decodeEntities(value);
}

function tag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return match ? unwrap(match[1]) : '';
}

function attr(attrs, name) {
  const match = String(attrs).match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : '';
}

async function requestText(site, params, opts) {
  const url = buildApiUrl(site.api, params);
  const result = await fetchCms(url, opts);
  const text = result.text.replace(/^\uFEFF/, '').trim();
  if (!/<rss\b/i.test(text) && !/<list\b/i.test(text)) {
    throw new Error('站点返回的内容不是 XML 接口响应，可能该地址不是 T0 接口');
  }
  return { text, base: result.url || url };
}

function parseVideos(text, base, rawTokens = false) {
  const videos = [];
  const re = /<video(?:\s[^>]*)?>([\s\S]*?)<\/video>/gi;
  let match;
  while ((match = re.exec(text))) {
    const block = match[1];
    const ddFrom = [];
    const ddUrl = [];
    const dl = block.match(/<dl(?:\s[^>]*)?>([\s\S]*?)<\/dl>/i);
    if (dl) {
      const ddRe = /<dd\b([^>]*)>([\s\S]*?)<\/dd>/gi;
      let dd;
      while ((dd = ddRe.exec(dl[1]))) {
        ddFrom.push(attr(dd[1], 'flag') || `线路${ddFrom.length + 1}`);
        ddUrl.push(unwrap(dd[2]).trim());
      }
    }
    videos.push({
      id: shortText(tag(block, 'id'), 120),
      name: shortText(tag(block, 'name'), 120),
      poster: resolveMediaUrl(tag(block, 'pic'), base),
      remarks: shortText(tag(block, 'note') || tag(block, 'state'), 30),
      year: shortText(tag(block, 'year'), 4),
      category: shortText(tag(block, 'type'), 30),
      summary: cleanText(tag(block, 'des') || tag(block, 'intro'), 900),
      lines: splitPlayLines(ddFrom.join('$$$'), ddUrl.join('$$$'), base, { rawTokens }),
    });
  }
  return videos;
}

function cleanYear(value) {
  return /^\d{4}$/.test(value) && value !== '0000' ? value : '';
}

async function requestHome(site, opts) {
  try { return await requestText(site, { ac: 'class' }, opts); }
  catch { return requestText(site, {}, opts); }
}

export async function homeSite(site, opts = {}) {
  const response = await requestHome(site, opts);
  return { categories: parseCategories(response.text), firstPage: await homeVideos(site, 1, opts, response) };
}

export async function listCategories(site, opts = {}) {
  return parseCategories((await requestHome(site, opts)).text);
}

function parseCategories(text) {
  const out = [];
  const re = /<ty\b([^>]*)>([\s\S]*?)<\/ty>/gi;
  let match;
  while ((match = re.exec(text))) {
    const name = shortText(cleanText(unwrap(match[2])), 30);
    if (!name) continue;
    out.push({ id: attr(match[1], 'id'), name, parent: '0' });
    if (out.length >= 60) break;
  }
  return out;
}

export async function searchSite(site, keyword, page, opts = {}) {
  let result;
  try { result = await requestText(site, { ac: 'list', wd: keyword, pg: page }, opts); }
  catch { result = await requestText(site, { ac: 'videolist', wd: keyword, pg: page }, opts); }
  let { text, base } = result;
  let videos = parseVideos(text, base);
  if (videos.length === 0) {
    // 有些站点 ac=list 不带搜索词，回退 videolist 再试一次。
    try {
      const fallback = await requestText(site, { ac: 'videolist', wd: keyword, pg: page }, opts);
      const fallbackVideos = parseVideos(fallback.text, fallback.base);
      if (fallbackVideos.length > 0) { text = fallback.text; base = fallback.base; videos = fallbackVideos; }
    } catch { /* 保持原有结果 */ }
  }
  const items = videos
    .filter((video) => video.id && video.name)
    .slice(0, 60)
    .map((video) => ({
      id: video.id, name: video.name, poster: video.poster,
      remarks: video.remarks, year: cleanYear(video.year), category: video.category,
    }));
  const listAttrs = text.match(/<list\b([^>]*)>/i)?.[1] ?? '';
  const pageCount = Number(attr(listAttrs, 'pagecount') || page);
  const hasMore = items.length > 0 && Number.isFinite(pageCount) && page < pageCount;
  const total = Number(attr(listAttrs, 'recordcount') || 0);
  return { items, page, hasMore, total: Number.isFinite(total) && total > 0 ? total : items.length };
}

/** 分类浏览 / 最近更新：ac=list[&t=分类][&pg=页码]，个别只认 ac=videolist 的站点自动回退。 */
/** zyfun 的 homeVod：用 ac=class 的 <list> 当推荐/最新列表；缺海报时用 ac=detail 批量补全。 */
async function homeVideos(site, page, opts, response) {
  const result = response ?? await (page > 1 ? requestText(site, { ac: 'class', pg: page }, opts) : requestHome(site, opts));
  const listText = result.text;
  let { text, base } = result;
  let videos = parseVideos(text, base);
  if (videos.length && !videos[0].poster) {
    const ids = videos.map((video) => video.id).filter(Boolean).join(',');
    if (ids) {
      try {
        const full = await requestText(site, { ac: 'detail', ids }, opts);
        const filled = parseVideos(full.text, full.base);
        if (filled.length) { text = full.text; base = full.base; videos = filled; }
      } catch { /* 保持原列表 */ }
    }
  }
  const items = videos
    .filter((video) => video.id && video.name)
    .slice(0, 60)
    .map((video) => ({
      id: video.id, name: video.name, poster: video.poster,
      remarks: video.remarks, year: cleanYear(video.year), category: video.category,
    }));
  const listAttrs = listText.match(/<list\b([^>]*)>/i)?.[1] ?? '';
  const pageCount = Number(attr(listAttrs, 'pagecount') || page);
  const hasMore = items.length > 0 && Number.isFinite(pageCount) && page < pageCount;
  const total = Number(attr(listAttrs, 'recordcount') || 0);
  return { items, page: Number(attr(listAttrs, 'page')) || page, hasMore, total: Number.isFinite(total) && total > 0 ? total : items.length };
}

export async function browseSite(site, input = {}, opts = {}) {
  const page = Math.max(1, Number(input.page) || 1);
  const categoryId = String(input.categoryId ?? '').trim();
  // 与 zyfun 一致：未指定分类（推荐）走 homeVod，指定分类走 ac=videolist&t=&pg=。
  if (!categoryId) return homeVideos(site, page, opts);
  let result;
  try { result = await requestText(site, { ac: 'videolist', t: categoryId, pg: page }, opts); }
  catch { result = await requestText(site, { ac: 'list', t: categoryId, pg: page }, opts); }
  const videos = parseVideos(result.text, result.base);
  const items = videos
    .filter((video) => video.id && video.name)
    .slice(0, 60)
    .map((video) => ({
      id: video.id, name: video.name, poster: video.poster,
      remarks: video.remarks, year: cleanYear(video.year), category: video.category,
    }));
  const listAttrs = result.text.match(/<list\b([^>]*)>/i)?.[1] ?? '';
  const pageCount = Number(attr(listAttrs, 'pagecount') || page);
  const hasMore = items.length > 0 && Number.isFinite(pageCount) && page < pageCount;
  const total = Number(attr(listAttrs, 'recordcount') || 0);
  return { items, page: Number(attr(listAttrs, 'page')) || page, hasMore, total: Number.isFinite(total) && total > 0 ? total : items.length };
}

export async function detailSite(site, videoId, opts = {}) {
  // zyfun 用 ac=detail&ids=；老站点回退 videolist。
  let { text, base } = await requestText(site, { ac: 'detail', ids: videoId }, opts);
  let video = parseVideos(text, base, !!site.playUrl)[0];
  if (!video || !video.name) {
    ({ text, base } = await requestText(site, { ac: 'videolist', ids: videoId }, opts));
    video = parseVideos(text, base, !!site.playUrl)[0];
  }
  if (!video || !video.name) throw new Error('站点未返回该影片的详情');
  return {
    id: video.id || String(videoId), name: video.name, poster: video.poster,
    year: cleanYear(video.year), category: video.category, remarks: video.remarks,
    summary: video.summary, lines: video.lines,
  };
}
