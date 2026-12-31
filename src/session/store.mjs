// 每个插件实例独立持有。只把短小的界面偏好写入本地，浏览数据随插件销毁。
const PREFS = 'audio-cinema.browse.v1';
const minute = 60000;
export const lifetime = { list: 10 * minute, search: 5 * minute, detail: 15 * minute };

export function createSession(storage, now = () => Date.now()) {
  const pages = new Map();
  const positions = new Map();
  const pending = new Map();
  let prefs = new Map();
  try {
    const entries = JSON.parse(storage?.getItem(PREFS) || '[]');
    if (Array.isArray(entries)) prefs = new Map(entries.slice(-64));
  } catch { /* 无法读取偏好时从默认页面开始 */ }

  function put(map, key, value, limit) {
    map.delete(key);
    map.set(key, value);
    if (map.size > limit) map.delete(map.keys().next().value);
  }
  function clear(prefix) {
    for (const map of [pages, positions, pending]) {
      for (const key of map.keys()) if (key.startsWith(prefix)) map.delete(key);
    }
  }
  return {
    pref: key => prefs.get(key),
    remember(key, value) {
      if (prefs.get(key) === value) return;
      put(prefs, key, value, 64);
      try { storage?.setItem(PREFS, JSON.stringify([...prefs])); } catch { /* 仅本次会话有效 */ }
    },
    read(key) {
      const entry = pages.get(key);
      if (entry) put(pages, key, entry, 24);
      return entry?.value;
    },
    save(key, value, ttl = Infinity) {
      if (pages.get(key)?.value !== value) put(pages, key, { value, expires: now() + ttl }, 24);
    },
    fresh: key => (pages.get(key)?.expires ?? 0) > now(),
    scroll: key => positions.get(key) || 0,
    move: (key, top) => put(positions, key, top, 96),
    clear,
    // 清理后的旧请求不能删除同键的新请求。
    request(key, load) {
      if (!pending.has(key)) {
        const task = Promise.resolve().then(load).finally(() => {
          if (pending.get(key) === task) pending.delete(key);
        });
        pending.set(key, task);
      }
      return pending.get(key);
    },
  };
}

// 后台更新只替换已有行的内容，避免打乱分页顺序和用户当前阅读位置。
export function refreshRows(previous, incoming, key = item => item.id) {
  const latest = new Map(incoming.map(item => [key(item), item]));
  return previous.map(item => latest.get(key(item)) ?? item);
}
