# 音影院开发与兼容性说明

[返回首页](../README.md) · [后续优化清单](optimization.md)

## 架构

```
浏览器侧（lib/client.js，单文件 bundle，挂载到 DSH main 面板）
   ├─ 入口壳：client.cjs（插件作用域内共享 <audio>/player；CinemaPanel React 根；uiPrefs；槽位与样式注册）
   ├─ 工作区浮层：workspace-widgets.mjs、widgets/（FloatingReturn 悬浮播放器、FloatingLyrics 悬浮歌词、图标）
   ├─ 共用控件：controls.mjs（Toolbar、自绘 Select、SourceImport、ConfirmDialog、OpenSourceCredits）
   ├─ 音乐 UI：ui.mjs + music-ui/{shared,playlist,views,playbar,settings}.mjs（React，歌单 / 搜索 / 收藏历史 / 播放条歌词 / 设置）
   ├─ 影视 UI：film-ui.mjs、film-ui/（React，首页分类 / 搜索 / 详情 / 自定义视频控制条 / 设置内嵌站点管理，内联 hls.js）
   ├─ 影视播放控制：film-player.mjs（请求序号、HLS 实例、线路切换、断点续播、历史进度与资源释放）
   └─ 播放控制：player.mjs（<audio>、队列、解析、自动搜索、歌词与队列持久化；框架无关）
          │  ctx.remote.cinema.*   （dsh-typert-protocol / remotes）
          ▼
Host 侧（src/host.mjs，cordis 插件入口）
   ├─ 音乐引擎 engine.mjs、source-schema.mjs、template.mjs、upstream.mjs
   │    └─ music/{lx-runtime,lx-worker,lx-sdk,lx-media,lx-playback}.mjs
   │       （落雪 Worker 运行时、五平台搜索、封面/歌词、同曲换源与播放缓存）
   ├─ 影视引擎 film/engine.mjs、film/sites.mjs、film/media-proxy.mjs、film/adapters/{t0-xml,t1-json}.mjs、film/cms.mjs、film/m3u8.mjs
   ├─ 持久化：dsh-storage-domain 两个域（音乐 audio_cinema / 影视 audio_cinema_film）
   └─ 媒体代理：ctx.webServer 注册
         /audio-cinema/stream/*       音乐流（随机票据，转发 Range 与媒体请求头）
         /audio-cinema/film/play/*    影视直链 / HLS 主列表（按需重写）
         /audio-cinema/film/part/*    HLS 子列表、分片与密钥（临时 token）
```

- **入口与槽位**：向 `sidebar.panellist` 注册 `id: 'audio-cinema'`、`label: '音影院'` 图标项；页面本体注册到 `main` slot 的同名 key。`main` 是 keyed slot，切到工作区时 `CinemaPanel` 会卸载，但共享 `player` 和 `<audio>` 属于插件注入作用域，重新挂载时复用同一实例，因此后台播放不中断、队列与进度不丢。只有插件停用/卸载时作用域清理才停止音频。插件不修改 DSH 核心代码。
- **悬浮播放器**：`FloatingReturn` 同样由插件作用域持有，通过 `usePanelInfo` 判断当前面板是否为音影院；仅在离开且开关开启时渲染。拖动使用 Pointer Capture，位置保存在 `localStorage` 并在窗口缩放、展开、收起时夹回可视区域。
- **RPC 方法**（命名空间 `cinema`）：音乐 `state / action / search / playlists / playlistTracks / resolve / lyric / exportSources`；影视 `filmState / filmAction / filmExportSites / filmSearch / filmHome / filmBrowse / filmDetail / filmPlay`。入参和返回值均由 `src/protocol.mjs` 的 Typert codec 校验并限制长度。
- **落雪自定义源脚本怎么跑**：脚本在独立 `worker_threads` Worker 的 `vm` 上下文执行（不暴露 `process` / `require` / 文件系统），提供与落雪 2.x preload 一致的 `globalThis.lx` 接口；`lx.request` 回调交由主线程统一出站请求。搜索由插件内置五平台接口补足，播放地址由脚本 `musicUrl` 返回后再经宿主代理成同源流。纯声明式 JSON 配置不执行代码。
- **媒体代理**：浏览器不直接访问第三方媒体地址，所有出站请求由宿主发起；音乐播放地址用短时效随机票据换流，不把用户配置里的请求头或签名地址暴露给页面。HLS 播放列表和子列表里的 `URI`（子列表、分片、初始化段、`EXT-X-KEY` 密钥）统一改写到同源 `/audio-cinema/film/part/*`，兼容只认特定 Referer/UA 或 CORS 受限的源。
- **兼容**：宿主侧同时兼容 DSH 0.1.5-rc.1 时代与 0.4.x 的 `webServer.register`（新版 `resource(request) → Response`，旧版 Node `req/res` 处理器双实现）；Web 路由仅暴露带票据/临时 token 的媒体内容。

## 目录

```
src/
  host.mjs              宿主插件：注册 RPC + 媒体路由 + 持久化
  protocol.mjs          RPC 入参/返回值校验、常量与共享 codec
  engine.mjs            音乐引擎（音源、搜索、分类歌单、解析、歌词、封面、收藏/历史）
  music/
    lx-runtime.mjs      落雪脚本元数据、能力归一、Worker 生命周期与出站请求
    lx-worker.mjs       在 Worker + vm 里运行脚本、模拟落雪 lx 接口
    lx-sdk.mjs          五平台曲库搜索与结果归一（源脚本仅提供播放地址解析）
    lx-media.mjs        五平台封面与歌词适配、歌词解码（KRC / 加密 LRC 等）
    lx-playback.mjs     同曲匹配、平台切换、播放地址内存缓存
    platforms.mjs       平台歌单能力声明与适配器注册（经音乐快照下发）
    kuwo-charts.mjs     酷我分类歌单/曲目分页适配与 KUWO_PLAYLIST_CAPABILITY
  source-schema.mjs     audiocinema-source 校验与归一化
  template.mjs          {{路径}} 模板与取值
  upstream.mjs          出站请求（超时/大小上限/错误语义）
  player.mjs            浏览器音乐播放控制器（自动搜索、队列、播放、歌词）
  film-player.mjs       影视播放控制器（播放请求序号、HLS、线路切换、断点续播、资源释放）
  controls.mjs          共用工具栏、自绘下拉、导入表单、确认框、开源致谢（ES 模块，esbuild 打包）
  workspace-widgets.mjs 悬浮播放器与悬浮歌词（ES 模块，复用插件作用域内唯一播放器）
  session/              插件会话内的页面缓存、并发请求复用、偏好与滚动恢复
  ui.mjs                音乐界面根组件（CinemaApp / MusicShell，编排 music-ui 组件）
  music-ui/
    shared.mjs          图标、时间格式、列表行、基础状态与播放器订阅 hook
    playlist.mjs        歌单分类、目录卡片/列表、歌单详情
    views.mjs           搜索、收藏、历史、播放队列、音源管理
    playbar.mjs         播放条与歌词详情页
    settings.mjs        音乐/影视共用设置面板
  film-ui.mjs           影视界面（React：首页分类 / 搜索 / 详情 / 自定义视频控制）
  styles/cinema/        音乐与公共样式，按组件拆分的 17 个有序 CSS 文件
    000-shared.css      共享焦点色、间距、圆角令牌与基础 focus-visible 规则
    010-shell.css …     外壳、列表、播放条、歌词、队列、设置、浮层、歌单、深色主题等组件片段
  film.css              影视界面 af-* 样式（复用 styles/cinema 共享令牌）
  client.cjs            浏览器入口（共享播放器、uiPrefs、槽位/样式注册，接入工作区浮层）
  film/
    engine.mjs          影视引擎（站点、首页/分类、搜索、详情、播放、历史/收藏）
    cms.mjs             苹果 CMS 公共工具（取文本、拆线路）
    adapters/t0-xml.mjs T0 XML 适配器
    adapters/t1-json.mjs T1 JSON 适配器
    m3u8.mjs            HLS 播放列表重写
lib/client.js           构建产物（入口 + Player/Controls/UI/FilmUI + 样式 + hls.js 内联）
vendor/hls.min.js       HLS.js 1.x（Apache-2.0，见 vendor/hls.js.LICENSE）
examples/              可导入的示例配置
docs/                  音源与影视站点格式说明
test/                  node --test 单元测试与浏览器播放交互回归（音乐 / 播放器 / 影视 / 适配器 / 版本等）
scripts/build.mjs      构建 lib/client.js
scripts/live-source-check.mjs  真实音源可用性冒烟（test:live）
scripts/host-smoke.mjs  Host 冒烟测试
scripts/version.mjs    版本号校验、递增与 CHANGELOG 同步
scripts/link-dsh.mjs   本地开发时把 peerDependencies 软链到本机 DSH runtime（不要随包发布）
```

## 安装

发布产物是 `dist/dsh-audio-cinema-<version>.tgz`（`npm pack` 生成，内含构建好的 `lib/client.js`，使用者不需要再安装构建依赖）。

- **DSH 桌面端**：把 tgz 当作本地插件安装——profile 的 `package.json` 中 `dependencies` 添加 `"dsh-audio-cinema": "file:<tgz 绝对路径>"`，`dsh.profile.bundles` 追加 `"dsh-audio-cinema"`，在 profile 目录完成依赖安装并重启桌面端。左侧边栏出现「音影院」即安装成功。
- **独立测试 profile**：设置 `DSH_HOME` 指向临时目录，用 CLI 启动独立 web profile（不要用 desktop 名字，桌面端独占它），把包解到该 profile 的 `node_modules/dsh-audio-cinema`，并在 profile `package.json` 的 `dsh.profile.bundles` 追加包名后重启。

依赖：Node ≥ 22；DSH runtime ≥ 0.1.5-rc.1（已在本机 0.4.0-rc.1 桌面运行时上验证）。

## 版本管理

- 版本号采用 `x.y.z`，从 **0.3.1** 起步，当前版本以 `package.json` / `VERSION` 为准；显示在「设置」面板底部，并同步写入 `package.json`、`VERSION`、`CHANGELOG.md`。
- **每次更新都必须递增版本号**：常规更新执行 `npm run version:patch`；较大的功能更新用 `npm run version:minor`，破坏性变更用 `npm run version:major`。
- 可带更新说明：`npm run version:patch -- --note "修复影视搜索分页"`，脚本自动同步三个版本文件并在 `CHANGELOG.md` 顶部新增记录。
- 需要递增并立即重建客户端时用 `npm run release:patch`（同样提供 `release:minor` / `release:major`）。`npm run build`、`npm run version:check`、`npm test` 都会校验版本文件一致。
- 详细约定见 [AGENTS.md](../AGENTS.md)。纯构建产物不单独递增版本号，同一次更新只递增一次。

## 开发

```powershell
npm run build        # 生成 lib/client.js（模块源码 + 两份 CSS + vendor/hls.min.js 内联）
npm test             # node --test：引擎/播放器/界面控件/影视/版本等单元测试
npm run test:ui      # 真实 Chromium 播放交互回归（桌面/窄屏、静音媒体、模拟 RPC）
npm run version:check
npm run test:live -- --source <URL|本地.js>  # 可选：真实音源导入→搜索→解析→代理音频流冒烟
node scripts/host-smoke.mjs   # Host 冒烟测试（需本机 DSH runtime 可解析）
```

- `npm test` 已包含 `test/ui-playback.test.mjs`；本机缺少 Chromium 时该组用例会自动跳过，可先执行 `npx playwright-core install chromium`。浏览器用例只依赖内存 mock，不访问第三方服务。
- 客户端由 esbuild 从 `src/client.cjs` 统一打包，React 由宿主提供。音乐和影视共用时间格式与基础图标。
- `client.cjs` 为每个插件实例创建一个会话。页面卸载时释放视频资源，保留列表、分页、搜索和返回路径。缓存最多 24 项，滚动位置最多 96 处。搜索、列表和详情分别在 5、10、15 分钟后过期，返回页面时先显示原内容并尝试更新。多页列表只更新首页中匹配的行，手动刷新可重新获取列表。
- 桌面本地偏好保留音乐或影视模式、平台、分类、布局与排序。音乐续播进度按曲目记录，用户主动播放才恢复。搜索词、详情、列表结果和滚动位置不写入偏好。站点或音源变更后清理对应会话数据。
- 音乐播放器统一维护搜索和影视切换期间的暂停状态，浮窗只管理展示偏好。宿主和播放器通过 `track-key.mjs` 判断歌曲身份，独立 JSON 音源按来源区分，LX 脚本按平台共享曲库。
- 影视适配器的 `homeSite` 从同一次响应提取分类和首页。每个播放会话最多登记 8192 个不同的 HLS 资源，超限时拒绝新清单，保留已发放的地址。
- 排查桌面端升级后音乐和影视接口同时返回 404 时，将 `DSH_RUNTIME` 设为解包后的宿主运行时目录，`DSH_PROFILE_DEPS` 设为桌面配置目录（如 `$HOME/.dsh/profiles/desktop`），再运行 `node scripts/host-smoke.mjs`。这样可验证宿主与插件实际使用的不同版本依赖。测试使用独立存储，不改动桌面数据。
- 改 `src/client.cjs`、`controls.mjs`、`ui.mjs`、`music-ui/*.mjs`、`workspace-widgets.mjs`、`film-ui.mjs`、`film.css` 或 `src/styles/cinema/*.css` 等前端文件后执行 `npm run build`。样式片段按文件名排序拼接，新增片段请使用保持顺序的数字前缀。DSH 开发时客户端 bundle 热更新需宿主端运行同一份构建监听，或重载插件 / 重启。
- DSH 桌面端页面使用 `dsh-app:` 自定义协议。该协议下直接交给 `<audio>` 的代理音频流 `seekable` 范围只有 `0-0`，拖动进度或快进/快退时浏览器会把 `currentTime` 钳回 0；[播放器](../src/player.mjs) 因此在非 HTTP(S) 页面协议下先用 `fetch` 下载完整音频并转为 Blob URL 再播放，Web 端仍保持原来的流式播放。改动播放链路时不要移除这层缓存，否则桌面端“点快进反而从头开始”的问题会复发。
- `test:live` 使用内存状态，不访问正式存储、不把测试源写成内置；至少读取到一段有效音频头的流才算通过。支持多个 `--source`、`--providers kw,tx`、`--tracks 2`、`--json`，详见 `npm run test:live -- --help`。第三方脚本失效时会给出平台级失败原因，不要求所有声明平台都成功。
- 仓库内 `.test-results/` 是被忽略的本地验证目录：可放 Playwright 真实浏览器 E2E、独立测试 profile、截图和临时脚本，不作为交付物或发布包内容。真实上游测试还会受本机网络与第三方接口变动影响。

## 已知限制

- 落雪自定义源脚本运行在独立 `worker_threads` 的 `vm` 上下文中（不是进程级强隔离）；仅启用声明了 `musicUrl` 的 `kw/kg/tx/wy/mg` 平台，忽略 `local` 与仅歌词/封面动作。曲库搜索、封面与歌词由插件原生的五平台适配器补齐；上游改版、地区限制或断网时对应平台会失败（网易云常见连接重置），可换平台或音源。分类歌单依赖酷我接口可用性。
- 声明式音源和第三方落雪脚本的播放地址取决于脚本实现；插件只能验证解析结果并代理媒体流，不保证任意脚本都能长期可用。脚本只读取自身拿到的歌曲字段，不同源支持的平台 / 音质不同。
- 影视适配器只有 T0 XML 与 T1 JSON；zyfun 备份/配置中的其他 type（T3 drpy、xbpq、T4 等）会被保留但停用并说明原因。备份中的 `tbl_analyze`、`tbl_iptv`、`tbl_history` 等其它表不导入。
- `playUrl` 的 `json:` 解析接口、直链与 `.m3u8` 地址拼接可播；网页返回内嵌 `m3u8` 时会嗅探并验证后播放，但依赖额外脚本、加密解析或登录态且页面中无可用媒体地址的线路仍不支持，会给出明确错误。
- DRM（Widevine / FairPlay 等）加密流不支持；普通 HLS（含 `EXT-X-KEY` 密钥重写代理）支持。HLS 优先使用内联 hls.js，环境不支持 MSE 时回退 `<video>` 原生 HLS（如 Safari），两者都不可用会提示。
- 视频解码能力跟随运行环境（桌面版 Electron 支持 H.264/AAC；部分开源 Chromium 构建缺少相应解码器时 HLS 可能因编解码器报错，应改用支持该编码的 Chrome / 桌面端）。
- 第三方音源、站点接口与媒体内容的可用性、内容及授权由使用者自行判断；插件只做配置到请求的映射与本地播放代理。歌曲封面、歌词等只读取接口返回的数据，不执行上游返回的脚本。
