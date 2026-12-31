// 音乐平台歌单适配器与能力注册表：宿主按平台编号路由歌单请求，快照只暴露可序列化的能力声明。
import {
  KUWO_PLAYLIST_CAPABILITY,
  fetchKuwoPlaylists,
  fetchKuwoPlaylistPage,
} from './kuwo-charts.mjs';

const PLAYLIST_ADAPTERS = {
  kw: {
    capability: KUWO_PLAYLIST_CAPABILITY,
    fetchPlaylists: fetchKuwoPlaylists,
    fetchPlaylistPage: fetchKuwoPlaylistPage,
  },
};

/** 返回给协议层的平台能力声明（只读副本，避免界面快照被宿主缓存共享修改）。 */
export function listPlatformCapabilities() {
  return Object.values(PLAYLIST_ADAPTERS).map(({ capability }) => JSON.parse(JSON.stringify(capability)));
}

/** 获取指定平台的歌单适配器；未接入歌单能力的平台返回 null。 */
export function playlistAdapter(provider) {
  return PLAYLIST_ADAPTERS[provider] || null;
}
