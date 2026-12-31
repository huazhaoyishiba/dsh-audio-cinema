// 插件作用域内的悬浮播放器与悬浮歌词：共享同一个音乐播放器与音频元素。
import { CinemaIcon } from './widgets/shared.mjs';
import { createFloatingPlayer } from './widgets/floating-player.mjs';
import { createFloatingLyrics } from './widgets/floating-lyrics.mjs';

export function createWorkspaceWidgets(options) {
  return {
    FloatingReturn: createFloatingPlayer(options),
    FloatingLyrics: createFloatingLyrics(options),
    CinemaIcon,
  };
}
