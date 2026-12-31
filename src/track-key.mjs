// LX 脚本共享平台曲库，独立配置的歌曲编号只在本音源内有效。
export function trackKey(track) {
  const { provider = '', id = '', sourceId = '', sourceKind, raw } = track ?? {};
  const lx = sourceKind ? sourceKind === 'lx'
    : /^lx-[0-9a-f]{12}$/.test(sourceId) && raw?.source === provider;
  return lx || !sourceId ? `${provider}|${id}` : JSON.stringify([sourceId, provider, id]);
}
