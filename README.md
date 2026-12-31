# 音影院

音影院是 DeepSeek Harness 的音乐与影视插件。切回工作区也能继续听歌，追剧时自动保存观看进度。

[下载插件](https://github.com/huazhaoyishiba/dsh-audio-cinema/releases/latest) · [音乐音源配置](docs/music-sources.md) · [影视站点配置](docs/film-sites.md)

## 快速开始

从 v0.5.73 起，音影院需要 DeepSeek Harness 0.2.3 或更高版本。音视频播放需要登录宿主。

1. 下载 `dsh-audio-cinema.tgz`，按[安装说明](docs/development.md#安装)将插件添加到 DeepSeek Harness 桌面端。
2. 从左侧栏打开「音影院」，选择「音乐」或「影视」。
3. **插件不内置音源或影视站点。** 首次使用时，按页面提示导入可信的 LX 音源脚本、JSON 音源配置或 zyfun 站点配置。

收藏、播放历史和设置默认保存在本机。音源和站点可在「设置」中管理和导出。

## 音乐

- 按歌名、歌手或专辑搜索歌曲。选择「蜗牛音乐」后，还能按场景、心情和流派浏览歌单，切换列表或卡片视图。
- 查看同步歌词，管理播放队列，切换单曲循环、列表循环或随机播放。
- 回到工作区后，用悬浮播放器搜歌、切歌或查看队列。

![音乐界面](docs/screenshots/music.png)

## 影视

- 按分类浏览影片，搜索当前站点或同时搜索多个站点。
- 选择线路和剧集，切换清晰度、播放倍速或全屏模式。
- 自动连播下一集，也可以从观看历史继续播放。

![影视界面](docs/screenshots/film.png)

## 许可

音影院自身代码采用 [MIT 许可](LICENSE)。落雪音乐与 [hls.js](vendor/hls.js.LICENSE) 采用 Apache-2.0，[react-spinners](vendor/react-spinners.LICENSE) 和 NeteaseCloudMusicApi 采用 MIT。zyfun（AGPL-3.0）仅作兼容性参考。完整声明见 [NOTICE](NOTICE)。

[开发与兼容性说明](docs/development.md) · [更新日志](CHANGELOG.md)
