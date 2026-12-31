# 音影院后续优化清单

[开发与兼容性说明](development.md) · [更新日志](../CHANGELOG.md)

以 v0.5.40 为基线。清单内全部项目已完成：P1 补齐播放回归与性能基线、迁移共享控件/音乐界面/工作区浮层到 esbuild 独立打包、拆出影视播放控制器与页面组件、拆分音乐界面组件；P2 完成歌单分页与排序范围说明、统一平台歌单能力、下线无调用方的旧推荐接口，并按组件边界拆分样式与统一共享令牌。后续新增功能继续沿用 `npm test` 回归与版本递增约定。

已完成的长队列、切源搜索、音源保存失败回滚和播放进度订阅优化不再重复立项。运行时保留完整队列，重启后恢复当前歌曲附近最多 300 首。这个存储上限仍然有效。

## P1　优先处理

### 1. 固化播放交互测试和性能基线

- [x] 将本地验证过的关键交互整理成可重复运行的测试，覆盖桌面与窄窗口。用模拟 RPC、可控时钟和静音媒体，避免依赖第三方服务。
- [x] 分别检查歌单卡片、长曲目列表、歌词页和悬浮播放器。记录同一环境下 30 秒内的组件渲染次数与耗时，再决定是否需要列表虚拟化或更细的订阅。

**验收**　连续播放期间，只有进度变化时歌单列表不重新渲染。拖动进度后歌词同步，切到工作区再返回音影院不重启音频。打开歌单后返回，分类、视图和滚动位置保持不变。

入口包括 [播放器测试](../test/player.test.mjs)、[客户端工厂测试](../test/client-bundle.test.mjs) 和 [插件入口](../src/client.cjs)。

**验证记录（v0.5.42）**　新增 [播放交互回归](../test/ui-playback.test.mjs)：在真实 Chromium 中挂载构建产物 `lib/client.js` 与真实 React DOM，RPC 用内存 mock、媒体用静音 WAV、播放进度用可控时钟推进；夹具见 [浏览器侧](../test/helpers/ui-harness-browser.js) 与 [Node 侧](../test/helpers/ui-browser.mjs)。`npm run test:ui` 单独运行，`npm test` 一并执行；本机无 Chromium 时自动跳过，可先执行 `npx playwright-core install chromium`。

- 已覆盖桌面 1280×800 与窄屏 480×820；歌单目录 80 条、歌单详情 120 首，拖动进度到 50% 后歌词定位到对应句，悬浮歌词开关与当前句同步。
- 连续进度只触发 `PlayBar`、`LyricsOverlay`、展开态 `FloatingReturn` 和可见的 `FloatingLyrics` 重渲染；`CinemaApp`、`MusicShell`、`PlaylistHome`、`PlaylistCatalog`、`PlaylistDetail`、`TrackRow`、`QueuePanel` 均为 0 次。进度事件可被 React 合并，断言允许约 10% 合并。
- 打开歌单详情再返回：分类筛选、卡片视图、目录滚动位置（420px）和已加载的 80 条歌单保持不变；详情内部滚动 300px 不影响目录位置。
- 反复卸载/挂载音影院面板 5 轮：始终只有 1 个 `<audio>`，音频事件监听器数量不变，离开面板期间 `currentTime` 继续推进；悬浮播放器与主面板显示同一首歌并共享播放/暂停状态。插件作用域销毁后音频停止并从 DOM 移除。

同机基线（Chromium 160.0.8195.19、Node v24.22.3，同一无头浏览器会话的一次运行记录；耗时随机器负载浮动，仅作同环境对比，不作硬性阈值）：

| 场景 | 视口 | 模拟进度 | 进度事件 | 总耗时 | 平均/次 | 实际重渲染 |
| --- | --- | --- | --- | --- | --- | --- |
| 歌单详情 120 首 + 播放条 | 1280×800 | 30 秒 | 120 | 545.2ms | 4.5ms | PlayBar 119；其余组件 0 |
| 歌单详情 120 首 + 播放条 | 480×820 | 30 秒 | 120 | 577.5ms | 4.8ms | PlayBar 119；其余组件 0 |
| 歌词页（含播放条） | 1280×800 | 15 秒 | 60 | 272.5ms | 4.5ms | PlayBar 58、LyricsOverlay 58；列表 0 |
| 悬浮播放器展开态 | 1280×800 | 15 秒 | 60 | 261.8ms | 4.4ms | FloatingReturn 58；列表 0 |
| 悬浮播放器展开态 | 480×820 | 15 秒 | 60 | 264.5ms | 4.4ms | FloatingReturn 58；列表 0 |
| 悬浮歌词可见 | 1280×800 | 2 秒 | 8 | 9.8ms | 1.2ms | FloatingLyrics 4、PlayBar 5、LyricsOverlay 5；列表 0 |

结论：当前订阅粒度已满足“只有进度变化时列表不重渲染”，120 首长列表暂无虚拟化必要；若后续曲目规模明显增大，再用同一测试观察 `TrackRow`/`PlaylistDetail` 的挂载耗时。尚未覆盖真实 DSH 宿主槽位切换、真实网络/音源波动、真实音频解码与长时内存增长，后续拆分组件时继续沿用这组用例。

### 2. 简化客户端构建

- [x] 当前构建脚本手工拼接模块并禁止浏览器源码使用 import。先用已有的 esbuild 试迁一个独立控件，保留宿主模块加载器和外部 React，再逐步迁移其余模块。
- [x] 单独提交构建改动，避免与页面拆分同时进行，便于定位加载顺序或依赖问题。

**验收**　仍生成单文件 `lib/client.js`，宿主只提供一份 React。插件可加载，样式、加载动画、音乐后台播放和 HLS 播放正常。新增内部组件时无需手工修改工厂参数列表。

入口包括 [构建脚本](../scripts/build.mjs) 和 [客户端工厂测试](../test/client-bundle.test.mjs)。

**验证记录（v0.5.43）**　本轮只调整构建与对应测试，没有拆分页面：

- `src/controls.mjs` 迁移为标准 ES 模块，直接 `import * as React from 'react'` 与 `ClipLoader`；[构建脚本](../scripts/build.mjs) 用 esbuild 将控件模块（含其内部依赖）打成独立片段内联进 ModuleLoader 工厂，旧的 `spinnerBundle` / `clipLoader` 手工拼接与 `Controls(React, ClipLoader)` 工厂参数已删除。`ui.mjs`、`film-ui.mjs`、`player.mjs`、`protocol.mjs` 暂保持 import-free 由 `moduleBody` 内联，后续逐模块迁移。
- 修正 react-spinners 的 jsx-runtime 转接层：旧实现把 `key`（常为 `undefined`）作为第三参数传给 `React.createElement`，会覆盖 `props.children`，导致 ClipLoader 的 keyframes `<style>` 从未挂载、加载动画实际不旋转。现在先保留并移除 `config.children`，再正确传 key 与 children；浏览器用例断言 `.ac-ui-spinner` 的计算动画名及页面内 `ClipLoader-clip` 关键帧。
- 产物仍为单文件 `lib/client.js`，本次从 1000 KiB 降到 991 KiB（controls bundle 20 KiB）；客户端工厂仍只向宿主请求一次 React。
- 验证：`npm run build`、`npm run version:check`、`npm test`（121 项）全部通过；[控件测试](../test/controls.test.mjs) 与 [设置测试](../test/settings.test.mjs) 改为经 esbuild 打包并注入 mock React/ClipLoader；[客户端工厂测试](../test/client-bundle.test.mjs) 断言控件独立打包、不再占工厂参数且单文件仍内联两份样式/HLS/播放器；[播放交互回归](../test/ui-playback.test.mjs) 覆盖真实 Chromium 下加载动画与音乐后台播放。HLS/影视逻辑本轮未改动，原 film/m3u8 用例通过。
- 尚未覆盖：其余浏览器模块还未迁移到标准 import；真实 HLS 拉流未在本轮新增浏览器用例里重放（仅确认内联代码与既有用例正常）。

### 3. 分离影视播放控制和页面状态

- [x] 从 [FilmApp](../src/film-ui.mjs) 提取视频播放控制，集中管理播放请求序号、HLS 实例、线路切换、断点恢复和资源释放。页面保留导航、展示和用户输入。
- [x] 逐项检查同时保存在 React 状态和 ref 中的数据。仅在异步回调需要最新值时保留对应引用。
- [x] 将搜索、详情、站点管理按职责拆分，沿用现有 [影视引擎](../src/film/engine.mjs) 和 RPC 协议。

**验收**　快速连续选集或切线路时只播放最后一次选择。关闭播放页后旧请求不会重新启动视频。切回音乐后视频停止，重新打开能恢复集数和进度，自动连播只触发一次。

**验证记录（v0.5.44）**

- 新增 [影视播放控制器](../src/film-player.mjs)（`createFilmPlayer`）：集中管理播放请求序号、HLS 实例与清晰度、线路切换、断点续播、历史进度和视频资源释放；[FilmApp](../src/film-ui.mjs) 只保留页面导航、展示和用户输入，并把搜索、详情、站点管理拆成 `FilmSearchView`、`FilmDetailView`、`FilmSourcesManager` 三个独立组件。
- 从 FilmApp 删除与 React 重复的 `playing` / `stageOpen` / `hlsLevel` 状态及 `playingRef`、`stageOpenRef`、`connectedRef`、`hlsRef`、`pendingResumeRef`、`lastSavedAtRef`、`playSeqRef`、`videoEventsRef`，同时移除没有读取方的 `detailSiteIdRef`、`detailVideoIdRef`、`detailLineRef`；只保留 DOM 引用、异步回调需要的最新值、并发锁和计时器引用。
- 修复关闭播放页的竞态：加载中的请求关闭后作废序号并清理播放状态，旧请求返回不再设置视频源或起播；HLS 清单在关闭后解析完成也不会自动播放，重新打开后按用户操作继续。
- 验证：新增 [影视播放控制器测试](../test/film-player.test.mjs) 4 项（快速连续选集/切线路只播最后选择、关闭页后旧请求与 HLS 清单不重启、卸载保存记录并恢复集数进度且自动连播只一次、HLS 致命错误与清晰度切换）；[浏览器回归](../test/ui-playback.test.mjs) 新增影视用例，在真实 Chromium 中验证快速连点两集、收起/继续、切回音乐、从历史恢复第 2 集约 12 秒进度。`npm run version:check`、`npm run build`、`npm test`（127 项）全部通过。
- 尚未覆盖：真实第三方站点的 HLS 拉流与 DSH 桌面端实际 HLS 解码（本轮用静音媒体与假 HLS 实例验证控制逻辑）；收藏/历史列表仍保留在 FilmApp 内渲染，未单独拆出组件。

### 4. 拆分音乐界面与工作区组件

- [x] 从 [音乐界面](../src/ui.mjs) 逐步分出歌单、歌曲列表、播放条、歌词和设置。从 [插件入口](../src/client.cjs) 分出悬浮播放器与悬浮歌词。
- [x] 保留插件作用域内唯一的 [音乐播放器](../src/player.mjs) 和音频元素，页面组件只订阅自身需要的数据。搜索、收藏、队列继续复用现有控制器。

**验收**　主面板和悬浮播放器的歌曲、播放状态及队列始终一致。反复切换工作区不会增加音频元素或事件监听器，卸载后不再播放。

**验证记录（v0.5.45）**

- 音乐界面拆成标准 ES 模块：[ui.mjs](../src/ui.mjs) 只负责 `CinemaApp` / `MusicShell` 编排，[music-ui/shared.mjs](../src/music-ui/shared.mjs) 提供基础图标/列表行/订阅 hook，[music-ui/playlist.mjs](../src/music-ui/playlist.mjs) 负责歌单分类与详情，[music-ui/views.mjs](../src/music-ui/views.mjs) 负责搜索/收藏/历史/队列/音源管理，[music-ui/playbar.mjs](../src/music-ui/playbar.mjs) 负责播放条与歌词页，[music-ui/settings.mjs](../src/music-ui/settings.mjs) 负责共用设置面板；由 esbuild 打包为单个 UI 片段，React 与 Controls 仍取宿主注入的同一实例。
- 从 [client.cjs](../src/client.cjs) 拆出 [workspace-widgets.mjs](../src/workspace-widgets.mjs)（`createWorkspaceWidgets`），悬浮播放器、悬浮歌词与图标独立维护；入口壳只创建一次共享播放器、uiPrefs 和音频元素并完成槽位注册，两处浮层继续复用同一播放器状态与队列。
- 订阅边界保持不变：列表/设置只订阅普通状态更新，`PlayBar` 与歌词页按需跟随进度；悬浮播放器仅在离开音影院且可见时订阅，展开态才接收进度；悬浮歌词仅开启且可见时跟随进度。
- 验证：`npm run version:check`、`npm run build`、`npm test`（128 项）全部通过；真实 Chromium 回归覆盖歌单往返、30 秒连续进度渲染基线、共享控件加载动画、歌词/悬浮歌词、影视快速选集与恢复、以及工作区切换后悬浮播放器与主面板歌曲/播放状态/120 首队列一致、单音频元素、监听器数量不变、卸载停止。
- 尚未覆盖：FilmUI 仍由 `moduleBody` 拼接（后续可继续迁移到标准 ES 模块）；真实 DSH 桌面端升级安装后的长时运行与真实 HLS 解码未在本轮重新实测。

## P2　按功能演进处理

| 待办 | 实施范围 | 验收标准 |
| --- | --- | --- |
| 5. 明确歌单排序范围（已完成） | [歌单界面](../src/music-ui/playlist.mjs) 已改为分页加载 [分类接口](../src/music/kuwo-charts.mjs)（每页 80 个）；切换排序时重排当前已加载列表，加载更多只排序新页并追加在末尾，不移动已有行；目录顶部不再显示提示文案。 | 若接入分页，切换分类时丢弃旧页，追加时去重，失败可重试；加载更多不重排已有列表，避免滚动跳动。 |
| 6. 统一平台能力（已完成） | 新增 [平台歌单注册表](../src/music/platforms.mjs)，分类、排序语义与平台能力声明由 [酷我适配器](../src/music/kuwo-charts.mjs) 提供，写入音乐快照并经 [协议](../src/protocol.mjs) 校验后下发给界面；界面不再硬编码平台 ID 或分类编号。 | 不支持歌单的平台仍可搜索歌曲。切平台后不混用分类编号或曲目来源。 |
| 7. 评估旧推荐接口（已完成） | 核对客户端与历史版本后确认当前客户端无调用；已从 [协议](../src/protocol.mjs)、[宿主](../src/host.mjs)、[音乐引擎](../src/engine.mjs) 移除 recommend，并删除只服务旧推荐的 `provider-charts.mjs`；分类歌单使用的解析与能力声明保留。 | 首页不请求推荐。若移除接口，协议、宿主、引擎和测试同步更新，保留分类歌单使用的公共解析代码。 |
| 8. 整理主题和样式（已完成） | 音乐与公共样式按组件拆到 [styles/cinema](../src/styles/cinema)（17 个有序片段），共享焦点色、间距与圆角令牌；影视样式 [film.css](../src/film.css) 改用同一组令牌。 | 桌面与窄屏下检查浅色、深色主题。分类弹层、设置面板和播放器无重叠，退出插件后宿主外观恢复。 |

**验证记录（v0.5.48）**

- 调用方核对：当前 [客户端入口](../src/client.cjs)、[音乐界面](../src/music-ui) 与 [影视界面](../src/film-ui.mjs) 均不包含 `recommend` 调用；桌面 profile 已安装的 0.5.38 也已是分类歌单首页。Git 历史显示只有 0.5.38 之前的旧客户端会调用推荐 RPC，宿主与客户端随同一包升级发布，因此决定下线无调用方接口。
- 协议、宿主、引擎同步移除：删除 `parseRecommendInput` / `parseRecommendResult` 与 `INVOCATIONS` 中的 recommend 项、`CinemaService.recommend`、`engine.recommend`、`RECOMMEND_PLAYLIST_GROUPS` 与 `MAX_RECOMMEND_TRACKS`；删除只服务旧推荐榜单的 `src/music/provider-charts.mjs` 及其测试。
- `kuwo-charts.mjs` 裁剪掉旧推荐使用的首页 NUXT、榜单接口与歌单详情页解析，仅保留分类歌单需要的 `cleanText` / `httpsUrl` / `toLxItem` / `toItems`、`fetchKuwoPlaylists`、`fetchKuwoPlaylistPage` 与 `KUWO_PLAYLIST_CAPABILITY`；VM 与封面依赖同步移除。
- 验证：删除旧推荐测试，新增构建断言检查协议/宿主/引擎/客户端/产物均不含 recommend；`npm run version:check`、`npm run build`、`npm test`（122 项）全部通过，首页与分类歌单回归继续正常。
- 说明：若将新宿主与 0.5.38 之前的旧客户端单独混用，旧客户端调用 recommend 会得到方法不存在；正常包升级会同时替换客户端与宿主，不属于支持场景。

**验证记录（v0.5.47）**

- 平台能力声明已从界面移出：[kuwo-charts.mjs](../src/music/kuwo-charts.mjs) 导出 `KUWO_PLAYLIST_CAPABILITY`（分类标签与编号、每页数量、默认排序、排序语义与文案）；[platforms.mjs](../src/music/platforms.mjs) 作为歌单适配器注册表提供 `listPlatformCapabilities()` 与 `playlistAdapter(provider)`，后续接入第二个歌单平台只需在对应适配器声明能力并注册。
- 宿主快照新增 `platforms` 字段，[协议层](../src/protocol.mjs) 新增 `parsePlatformCapabilities` 校验并在 `parseSnapshot` 中返回；`playlists` / `playlistTracks` 入参支持可选 `provider`，[音乐引擎](../src/engine.mjs) 按 provider 路由适配器并校验当前启用音源支持该平台，曲目 provider 跟随请求平台。
- 界面不再出现硬编码的 `kw` 判断或酷我分类编号：[SearchView](../src/music-ui/views.mjs) 从快照能力与当前音源 providers 判断歌单入口，不支持歌单的平台仍展示搜索页并可切回支持歌单的平台；[歌单组件](../src/music-ui/playlist.mjs) 的分类、排序、分页与详情请求全部携带能力声明中的平台编号，切换平台后歌单页按平台重新挂载。
- 验证：`test/engine.test.mjs` 覆盖快照平台能力、协议分页与 provider 路由/拒绝不匹配音源；[浏览器回归](../test/ui-playback.test.mjs) 新增平台切换用例，验证切到 QQ音乐 后可以搜索歌曲、歌单请求不会被发往不支持歌单的平台，切回酷我音乐后分类与曲目请求均携带 `provider=kw`；`npm run version:check`、`npm run build`、`npm test`（133 项）全部通过。
- 尚未覆盖：目前实际接入歌单能力的平台仍只有酷我；第二个平台的接口适配可在注册表上继续新增，不影响现有搜索平台。

**验证记录（v0.5.46）**

- 实测酷我分类接口：`order` / `sort` 等排序参数会被上游忽略，接口支持 `pn`（从 0 开始）、`rn` 分页并返回 `total`。原实现把界面页码 1 直接传给 `pn`，会跳过第一页；现已改为 `pn = page - 1`，每页 80 条。
- [分类接口](../src/music/kuwo-charts.mjs) 返回 `{ items, page, hasMore, total }`，[协议层](../src/protocol.mjs) 增加分页结果校验；`hasMore` 以上游 `total` 判断，缺总数时回退到本页是否满 80 条。真实上游验证：第 1 页 80 个、第 2 页 80 个、无重复，`total=43254`、`hasMore=true`。
- [歌单目录](../src/music-ui/playlist.mjs) 接入加载更多：首屏只取第 1 页，滚动到底追加下一页并按歌单 ID 去重；追加失败保留已加载列表并显示“重试”；切换分类通过组件重挂载与请求代次号丢弃旧页及晚到响应。
- 排序范围文案：按钮提示改为“已加载的歌单按播放量从高到低 / 按歌单编号从大到小（新加载的页追加在后）”；目录顶部原有“排序依据：当前已加载的 N 个歌单按…排序（共 T 个，已加载 N 个）”提示后已按反馈移除。
- 验证：`test/kuwo.test.mjs` 覆盖页码映射、总数与 `hasMore`；`test/engine.test.mjs` 覆盖分页结果协议校验；[浏览器回归](../test/ui-playback.test.mjs) 新增两项用例，验证 80→100 追加去重、第 2 页失败后重试成功、排序文案更新，以及快速切换分类后慢响应不会覆盖新分类列表。`npm run version:check`、`npm run build`、`npm test`（131 项）全部通过。
- 尚未覆盖：真正按全量歌单排序需要上游提供排序能力；当前按“已加载范围”排序并已在界面标明，不宣称全量榜单排名。

## 每轮交付检查

1. 针对本次改动补充回归用例，保留现有用户配置、收藏和播放历史。
2. 按 [项目约定](../AGENTS.md) 递增一次版本，执行 `npm run version:check`、`npm run build` 和 `npm test`。
3. 涉及界面时核对桌面与窄屏交互。涉及构建或宿主生命周期时，在 DeepSeek Harness 中验证加载、切换和卸载。
4. 在本清单中标记完成项，记录验证结果及尚未覆盖的场景。

**验证记录（v0.5.49）**

- 样式按组件边界拆分：[styles/cinema](../src/styles/cinema) 由 3 位数字前缀保证原始层叠顺序：`000-shared`、`shell`、`lists`、`playbar`、`lyrics`、`queue`、`sources`、`responsive`、`settings`、`film-host`、`widgets`、`floating-lyrics`、`select`、`playlist`、`dark-theme`、`dialogs`、`settings-embedded` 共 17 个 CSS 文件；[构建脚本](../scripts/build.mjs) 按文件名排序拼接为 `CINEMA_CSS` 内联，旧单文件 `src/cinema.css` 已移除。
- 共享令牌：`000-shared.css` 定义焦点色（浅色 `--ac-focus-color` / 柔和 `--ac-focus-color-soft` / 深色控件 `--ac-focus-color-dark`）、间距（4/6/10/14/18/24px）与圆角（8/10/15/999px），并提供低特异性的统一 `:focus-visible` 基础规则；音乐组件改用共享变量替换重复的 `rgba(...)` 焦点色与外边距/圆角常量，[film.css](../src/film.css) 的按钮间距/内边距、视图留白、结果头间距和播放控制条焦点色均改用共享令牌。
- 验证：`test/client-bundle.test.mjs` 新增静态检查，锁定 17 个样式文件、共享令牌、音乐与影视样式中的变量引用及构建入口；[浏览器回归](../test/ui-playback.test.mjs) 新增桌面 1280×800 与窄屏 480×820 两项用例，验证浅色/深色主题变量切换、分类弹层在视口内且不遮挡播放器、设置面板在视口内且处于 `z-index: 80` 高层级、页面与面板无横向溢出、卸载后宿主主题类移除且无页面错误。
- `npm run version:check`、`npm run build`、`npm test`（125 项）全部通过；构建产物 1016 KiB，其中音乐与公共样式 103 KiB、影视样式 29 KiB。
- 尚未覆盖：真实 DSH 桌面端宿主外壳的逐像素截图对比（本轮在 Chromium 夹具中验证了主题类挂载/清理与计算样式）；真实系统深浅色自动切换依赖宿主 `data-ds-dark-theme` 属性，沿用既有机制。
