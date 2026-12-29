// HLS 播放列表重写：把子列表、分片、密钥、初始化段的 URI 换成同源代理地址。
// 纯函数，便于单测；buildUrl(absoluteUrl, { playlist }) 返回替换后的地址（或 null 表示不处理）。

const PLAYLIST_TAG = /^#EXT-X-(MEDIA|I-FRAME-STREAM-INF|RENDITION-REPORT|IMAGE-STREAM-INF):/i;

function rewriteUri(uri, baseUrl, buildUrl, playlist) {
  const value = uri.trim();
  if (!value) return null;
  if (/^(data|blob|skd|file):/i.test(value)) return null;
  let absolute;
  try {
    absolute = new URL(value, baseUrl);
  } catch {
    return null;
  }
  if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return null;
  const replacement = buildUrl(absolute.toString(), { playlist });
  return typeof replacement === 'string' && replacement ? replacement : null;
}

/**
 * @param {string} text 原始 m3u8 文本
 * @param {string} baseUrl 播放列表的最终地址（跟随重定向之后），用于解析相对 URI
 * @param {(url: string, meta: { playlist: boolean }) => string | null} buildUrl
 */
export function rewritePlaylist(text, baseUrl, buildUrl) {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  const lines = source.split(/\r?\n/);
  const output = [];
  let nextIsVariant = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      output.push(raw);
      continue;
    }
    if (line.startsWith('#')) {
      if (/^#EXT-X-STREAM-INF:/i.test(line)) {
        nextIsVariant = true;
        output.push(line);
        continue;
      }
      if (line.includes('URI=')) {
        const playlist = PLAYLIST_TAG.test(line);
        const rewritten = line.replace(/URI=(?:"([^"]*)"|'([^']*)')/gi, (match, double, single) => {
          const target = rewriteUri(double ?? single ?? '', baseUrl, buildUrl, playlist);
          return target === null ? match : `URI="${target}"`;
        });
        output.push(rewritten);
        continue;
      }
      output.push(line);
      continue;
    }
    // 非注释行：紧跟在 #EXT-X-STREAM-INF 后面的是变体列表，其余是分片。
    const playlist = nextIsVariant;
    nextIsVariant = false;
    const target = rewriteUri(line, baseUrl, buildUrl, playlist);
    output.push(target === null ? raw : target);
  }
  return output.join('\n');
}

export function isPlaylist(text) {
  return /^\uFEFF?\s*#EXTM3U/.test(String(text ?? ''));
}
