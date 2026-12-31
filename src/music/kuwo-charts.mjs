// 酷我分类歌单适配：公开分类接口（分页）与歌单曲目接口。
// 旧「热门推荐」的首页 NUXT / 榜单解析已随 recommend 接口下线移除；分类歌单的公共转换与分页解析保留。
import { upstreamJson, UpstreamError } from '../upstream.mjs';

const MAX_ITEMS = 30;

const KUWO_PLAYLIST_PAGE_SIZE = 80;

// 酷我公开分类编号。热门标签复用下方分类，避免用标签文案搜索单曲。
const KUWO_PLAYLIST_GROUP_DEFS = [
  ['热门标签', '运动:366 情歌:2200 经典:1265 网络:621 短视频:2189 KTV:361 DJ:168 睡眠:354 轻音乐:173 古风:127 伤感:146 广场舞:334'],
  ['主题', '短视频:2189 经典:1265 情歌:2200 BGM:2199 演唱会:2212 游戏:1877 怀旧:155 合唱:2201 网络:621 儿童:171 ACG:181 影视:180 网红:1879 春节:2190 翻唱:1848'],
  ['场景', '开车:376 运动:366 睡眠:354 跳舞:378 学习:1876 清晨:353 KTV:361 店铺专用:263 校园:382 旅行:375 工作:386 广场舞:334 通勤:2202 宅家:2203 Citywalk:2214 露营:2213'],
  ['心情', '伤感:146 解压:62 励志:58 开心:143 甜蜜:137 兴奋:139 安静:67 思念:160'],
  ['年代', '00后:640 90后:639 80后:638 70后:637'],
  ['流派', '流行:393 DJ:168 古风:127 佛乐:220 轻音乐:173 纯音乐:577 电子:391 喊麦:216 3D:1366 器乐:578 摇滚:389 民歌:1921 民谣:392 古典:390 嘻哈:387 乡村:399 爵士:397 R&B:394'],
  ['语种', '华语:37 欧美:35 韩语:1093 粤语:13 日语:1091 小语种:12'],
];

/**
 * 平台歌单能力声明：分类编号、排序语义与文案跟随酷我适配器维护，
 * 由宿主写入音乐快照并经协议提供给界面，界面不再硬编码平台 ID 或分类编号。
 */
export const KUWO_PLAYLIST_CAPABILITY = {
  id: 'kw',
  playlists: {
    pageSize: KUWO_PLAYLIST_PAGE_SIZE,
    defaultSort: 'new',
    groups: KUWO_PLAYLIST_GROUP_DEFS.map(([label, tags]) => ({
      label,
      tags: tags.split(' ').map((pair) => {
        const [name, id] = pair.split(':');
        return { id, name };
      }),
    })),
    sorts: [
      { id: 'hot', label: '最热', basis: 'plays', orderText: '按播放量从高到低', title: '已加载的歌单按播放量从高到低排序（新加载的页追加在后）' },
      { id: 'new', label: '最新', basis: 'id', orderText: '按歌单编号从大到小', title: '已加载的歌单按歌单编号从大到小排序（新加载的页追加在后）' },
    ],
  },
};

function cleanText(value) {
  return String(value ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
}

function httpsUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  if (/^http:\/\//i.test(raw)) return raw.replace(/^http:\/\//i, 'https://');
  return /^https:\/\//i.test(raw) ? raw : '';
}

/** 把页面里的歌曲对象整理成 LX 脚本可识别的 kw 音乐信息。 */
function toLxItem(song) {
  if (!song || typeof song !== 'object') return null;
  const name = cleanText(song.name);
  if (!name) return null;
  const fromMusicId = String(song.musicrid ?? '').replace(/^MUSIC_/i, '');
  const rawRid = song.rid ?? (fromMusicId || song.id);
  const rid = Number(rawRid);
  if (!Number.isSafeInteger(rid) || rid <= 0) return null;
  const cover = httpsUrl(song.albumpic || song.pic || song.pic120 || '');
  // kbangserver 的 duration 是试听片段（几十秒），song_duration 才是整首时长；NUXT 条目只有完整 duration。
  const interval = Math.round(Math.max(Number(song.duration) || 0, Number(song.song_duration) || 0));
  return {
    singer: cleanText(song.artist),
    name,
    albumName: cleanText(song.album),
    albumId: String(song.albumid ?? ''),
    source: 'kw',
    interval: Math.max(0, interval),
    songmid: String(rid),
    rid,
    img: cover,
    lrc: null,
    types: [{ type: '128k' }, { type: '320k' }],
    _types: { '128k': {}, '320k': {} },
    typeUrl: {},
  };
}

function toItems(musicList) {
  if (!Array.isArray(musicList)) return [];
  // 数据来自 vm 沙箱的不同 realm，用 Array.from 转回宿主数组，避免跨 realm 原型干扰后续断言与序列化。
  return Array.from(musicList, (song) => toLxItem(song)).filter(Boolean).slice(0, MAX_ITEMS);
}

/** 解析页面里的 window.__NUXT__ 对象。 */

/**
 * 分类歌单接口：上游不支持排序参数（order/sort 会被忽略），但支持 pn（从 0 开始）与 rn 分页并返回 total。
 * 这里返回结构化分页信息，由界面在已加载结果内按播放量或编号排序，并明确标注排序范围。
 */
export async function fetchKuwoPlaylists({ id, page }, { fetchImpl, timeoutMs }) {
  const pageNo = Math.max(1, Math.round(Number(page) || 1));
  const pageSize = KUWO_PLAYLIST_PAGE_SIZE;
  const url = 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagPlayList?' + new URLSearchParams({
    id, pn: String(pageNo - 1), rn: String(pageSize),
  });
  const result = await upstreamJson(fetchImpl, url, { timeoutMs });
  const payload = result?.data;
  const list = payload?.data;
  if (!Array.isArray(list)) throw new UpstreamError('酷我歌单列表格式异常');
  const unique = new Map();
  for (const entry of list) {
    const key = String(entry?.id ?? '');
    const name = cleanText(entry?.name).slice(0, 200);
    if (!/^[1-9]\d{0,19}$/.test(key) || !name) continue;
    unique.set(key, {
      id: key, name, creator: cleanText(entry.uname).slice(0, 100), cover: httpsUrl(entry.img),
      total: Math.max(0, Math.floor(Number(entry.total) || 0)),
      plays: Math.max(0, Math.floor(Number(entry.listencnt) || 0)),
    });
  }
  const items = [...unique.values()];
  const total = Math.max(0, Math.floor(Number(payload?.total) || 0));
  return {
    items,
    page: pageNo,
    hasMore: list.length > 0 && (total > 0 ? pageNo * pageSize < total : list.length >= pageSize),
    total,
  };
}

export async function fetchKuwoPlaylistPage({ id, page }, { fetchImpl, timeoutMs }) {
  const params = new URLSearchParams({
    op: 'getlistinfo', pid: id, pn: page - 1, rn: MAX_ITEMS, encode: 'utf8', keyset: 'pl2012',
    identity: 'kuwo', pcmp4: 1, vipver: 'MUSIC_9.1.1.2_BCS2', newver: 1,
  });
  const data = await upstreamJson(fetchImpl, 'https://nplserver.kuwo.cn/pl.svc?' + params, { timeoutMs });
  if (!Array.isArray(data?.musiclist)) throw new UpstreamError('酷我歌单曲目格式异常');
  const items = toItems(data.musiclist);
  return { items, hasMore: items.length > 0 && page * MAX_ITEMS < Number(data.total) };
}
