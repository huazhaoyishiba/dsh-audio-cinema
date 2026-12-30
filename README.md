# 音影院（dsh-audio-cinema）

DeepSeek Harness 的原生音乐 + 影视插件。一个包、一个入口：安装后左侧边栏出现「音影院」，顶部工具栏可在**音乐**与**影视**之间切换。无需注册账号，不依赖官方音乐平台登录；收藏、历史、音源/站点配置及偏好默认只保存在本机。

## 主要功能

### 音乐

![音乐界面](docs/screenshots/music.png)

- **不内置任何音源**，首次使用由空态页引导导入自己的音源。支持落雪音乐自定义源脚本（`.js`，在线地址 / 粘贴 / 选文件）和音影院声明式 JSON 配置。
- 内置移植自 LX Music 的五平台曲库搜索（酷我 / 酷狗 / QQ / 网易云 / 咪咕）；输入关键词后 320ms 防抖自动搜索，输入法组合输入期间不误触发，回车可立即搜索。搜索结果滚动到底自动追加下一页。
- 首页提供**热门推荐**（网易云热歌榜，主流接口失败时走镜像兜底，封面经图片代理取回），点击卡片即可播放；当前音源未声明 `wy` 平台时不显示推荐，加载失败会展示原因并可重试。
- 播放队列、列表循环 / 单曲循环 / 随机播放、上一首 / 下一首、进度拖动、音量与静音；收藏、历史、歌词、封面与封面回填；播放偏好与队列保存在本机。
- 点击底部播放条左侧头像打开歌词页。歌词页底部也能暂停、切歌、拖动进度、切换播放模式、调节音量和打开播放队列。落雪脚本解析失败时会在同一脚本支持的其他平台匹配同曲并自动换源，播放地址带内存缓存，播放条标明实际平台。
- **落雪曲目的封面与歌词由插件原生五平台适配器补齐**（酷我、酷狗、QQ、网易云、咪咕），不要求脚本实现 `lyric` / `pic` 动作；历史或收藏缺少封面时，播放取歌词会回填封面并写回存储。
- 切到工作区或 DSH 其他面板时音乐继续后台播放；离开音影院时可在右下角使用**可拖动悬浮播放器**继续控制（见下）。

### 影视

![影视界面](docs/screenshots/film.png)

- 支持导入 zyfun 完整备份（`tbl_site`）、zyfun 风格站点配置或苹果 CMS T1 JSON 接口；当前内置 **T0 XML** 与 **T1 JSON** 两类适配器。
- 影视首页提供推荐 / 最近更新与主、子分类浏览：主分类可横向滚动并吸顶，子分类可快捷切换，列表滚动到底自动加载下一页；切换当前站点会自动刷新首页。搜索支持当前站点或全部启用站点，聚合结果自动合并去重并滚动追加下一页。
- 详情页展示海报、简介、收藏按钮、线路与剧集；直链直接播放，HLS 由内联 hls.js 播放。网页型线路若返回内嵌 `m3u8`（或可验证的媒体地址）会先嗅探再播放，无法解析时会给出明确提示。
- 影视播放器使用自定义控制条：上一集 / 下一集、进度拖动、快退 / 快进 10 秒、HLS 清晰度与线路切换、倍速（0.75x–2x）、音量 / 静音、全屏；播放结束后自动续播下一集。
- 快捷键：`Space` 播放/暂停、`←` / `→` 快退/快进 10 秒、`F` 全屏、`M` 静音、`Esc` 关闭菜单或收起播放器（输入框内不拦截）。
- 支持观看历史续播（按影片、线路与集数恢复进度）、收藏与详情页一键继续观看；播放中会周期性保存进度。

### 切换保护

- 音乐与影视互切时，如果歌曲或视频正在播放，会先弹出确认框；确认后才暂停音乐并进入影视，或停止视频、保存历史并回到音乐，避免误切丢失播放进度。

### 工作区悬浮播放器

- 向宿主 `shell.overlay` 注册，只在离开音影院且设置中开启时出现，默认开启、自动收起为可拖动圆形按钮。按钮显示当前封面或音影院图标，播放中带状态小圆点。
- 点击展开为迷你播放器：显示歌曲 / 歌手、进度条、上一首 / 播放暂停 / 下一首、自动搜索框，以及可滚动的播放队列或搜索结果；点击条目可直接播放。卡片顶部可拖动，内置「打开音影院」按钮通过宿主布局 API 返回主面板。
- 位置会限制在当前视口内并记住；回到音影院或关闭开关时自动收起，位置保留。`Esc` 可收起展开卡片。悬浮开关由音乐与影视共用，偏好保存在浏览器 `localStorage`：`audio-cinema.workspace-return-widget`（开启 `1` / 关闭 `0`，默认开启），位置键为 `audio-cinema.workspace-player-position`。

### 界面与主题

- 音乐与影视共用顶部工具栏：左侧分段切换「音乐 / 影视」，中间是搜索框、平台/范围选择与搜索按钮，右侧是「收藏」「历史」和「设置」。音源与站点不再占用顶部导航，统一收进设置里管理。底部播放条提供歌曲控制、进度、音量、歌词（头像入口）与队列。
- 采用**中性冷灰 + 蓝色交互色**；完整支持跟随宿主 `data-ds-dark-theme` 的浅色 / 深色主题切换，包括列表、队列、设置、下拉菜单、悬浮播放器与影视页。
- 进入音影院后面板挂载期间会给 `body` 加 `audio-cinema-host-theme`，以 `!important` 覆盖宿主主题写在行内样式上的侧栏与标题栏 token，让 DSH 原生左侧栏 / Windows 顶部标题栏跟随音影院配色（深色主题使用深石墨灰变体）。切到其他面板卸载后类被移除，外壳恢复宿主原主题。
- 从音乐或影视页打开「设置」，都能在同一个面板中调整音乐音质、影视搜索范围、当前站点和工作区悬浮播放器。点「管理音源」或「管理站点」进入对应的内嵌管理页，可以设为当前、移除、展开导入表单，也可启用或停用影视站点。两个管理页都支持「导出音源」/「导出站点」下载 JSON 备份，备份可通过对应的导入表单重新导入；没有可导出项时按钮禁用。调整设置无需切换页面，听歌时管理站点不会暂停音乐。更改即时生效并保存在本机。按 `Esc` 从子页返回，再按一次关闭面板。没有站点、站点配置尚在读取或读取失败时，设置主菜单的「导入站点」与「管理站点」始终可点，首次使用时突出「导入站点」；进入站点管理会直接展开导入表单（读取失败时保留错误说明与「重试」），配置读取完成后不会把用户手动收起的表单重新打开。已有站点时进入管理只展示列表，仍可手动展开导入。
- 设置底部显示当前版本与 **「开源致谢」**：列出落雪音乐（Apache-2.0）、zyfun（AGPL-3.0，仅兼容参考）、hls.js（Apache-2.0）及 NeteaseCloudMusicApi（MIT）的用途、项目主页与许可证链接，并可返回设置。

## 架构

```
浏览器侧（lib/client.js，单文件 bundle，挂载到 DSH main 面板）
   ├─ 入口壳：client.cjs（插件作用域内共享 <audio>/player；CinemaPanel React 根；FloatingReturn 悬浮播放器；uiPrefs）
   ├─ 共用控件：controls.mjs（Toolbar、自绘 Select、SourceImport、ConfirmDialog、OpenSourceCredits）
   ├─ 音乐 UI：ui.mjs（React，热门推荐 / 搜索 / 歌词 / 队列 / 共用设置，内嵌音源管理）
   ├─ 影视 UI：film-ui.mjs（React，首页分类 / 搜索 / 详情 / 自定义视频控制条 / 设置内嵌站点管理，内联 hls.js）
   └─ 播放控制：player.mjs（<audio>、队列、解析、自动搜索、歌词与队列持久化；框架无关）
          │  ctx.remote.cinema.*   （dsh-typert-protocol / remotes）
          ▼
Host 侧（src/host.mjs，cordis 插件入口）
   ├─ 音乐引擎 engine.mjs、source-schema.mjs、template.mjs、upstream.mjs
   │    └─ music/{lx-runtime,lx-worker,lx-sdk,lx-media,lx-playback}.mjs
   │       （落雪 Worker 运行时、五平台搜索、封面/歌词、同曲换源与播放缓存）
   ├─ 影视引擎 film/engine.mjs、film/adapters/{t0-xml,t1-json}.mjs、film/cms.mjs、film/m3u8.mjs
   ├─ 持久化：dsh-storage-domain 两个域（音乐 audio_cinema / 影视 audio_cinema_film）
   └─ 媒体代理：ctx.webServer 注册
         /audio-cinema/stream/*       音乐流（随机票据，转发 Range 与媒体请求头）
         /audio-cinema/film/play/*    影视直链 / HLS 主列表（按需重写）
         /audio-cinema/film/part/*    HLS 子列表、分片与密钥（临时 token）
```

- **入口与槽位**：向 `sidebar.panellist` 注册 `id: 'audio-cinema'`、`label: '音影院'` 图标项；页面本体注册到 `main` slot 的同名 key。`main` 是 keyed slot，切到工作区时 `CinemaPanel` 会卸载，但共享 `player` 和 `<audio>` 属于插件注入作用域，重新挂载时复用同一实例，因此后台播放不中断、队列与进度不丢。只有插件停用/卸载时作用域清理才停止音频。插件不修改 DSH 核心代码。
- **悬浮播放器**：`FloatingReturn` 同样由插件作用域持有，通过 `usePanelInfo` 判断当前面板是否为音影院；仅在离开且开关开启时渲染。拖动使用 Pointer Capture，位置保存在 `localStorage` 并在窗口缩放、展开、收起时夹回可视区域。
- **RPC 方法**（命名空间 `cinema`）：音乐 `state / action / search / recommend / resolve / lyric`；影视 `filmState / filmAction / filmSearch / filmHome / filmBrowse / filmDetail / filmPlay`。入参和返回值均由 `src/protocol.mjs` 的 Typert codec 校验并限制长度。
- **落雪自定义源脚本怎么跑**：脚本在独立 `worker_threads` Worker 的 `vm` 上下文执行（不暴露 `process` / `require` / 文件系统），提供与落雪 2.x preload 一致的 `globalThis.lx` 接口；`lx.request` 回调交由主线程统一出站请求。搜索由插件内置五平台接口补足，播放地址由脚本 `musicUrl` 返回后再经宿主代理成同源流。纯声明式 JSON 配置不执行代码。
- **媒体代理**：浏览器不直接访问第三方媒体地址，所有出站请求由宿主发起；音乐播放地址用短时效随机票据换流，不把用户配置里的请求头或签名地址暴露给页面。HLS 播放列表和子列表里的 `URI`（子列表、分片、初始化段、`EXT-X-KEY` 密钥）统一改写到同源 `/audio-cinema/film/part/*`，兼容只认特定 Referer/UA 或 CORS 受限的源。
- **兼容**：宿主侧同时兼容 DSH 0.1.5-rc.1 时代与 0.4.x 的 `webServer.register`（新版 `resource(request) → Response`，旧版 Node `req/res` 处理器双实现）；Web 路由仅暴露带票据/临时 token 的媒体内容。

## 目录

```
src/
  host.mjs              宿主插件：注册 RPC + 媒体路由 + 持久化
  protocol.mjs          RPC 入参/返回值校验、常量与共享 codec
  engine.mjs            音乐引擎（音源、搜索、热门推荐、解析、歌词、封面、收藏/历史）
  music/
    lx-runtime.mjs      落雪脚本元数据、能力归一、Worker 生命周期与出站请求
    lx-worker.mjs       在 Worker + vm 里运行脚本、模拟落雪 lx 接口
    lx-sdk.mjs          五平台曲库搜索与结果归一（源脚本仅提供播放地址解析）
    lx-media.mjs        五平台封面与歌词适配、歌词解码（KRC / 加密 LRC 等）
    lx-playback.mjs     同曲匹配、平台切换、播放地址内存缓存
  source-schema.mjs     audiocinema-source 校验与归一化
  template.mjs          {{路径}} 模板与取值
  upstream.mjs          出站请求（超时/大小上限/错误语义）
  player.mjs            浏览器音乐播放控制器（自动搜索、队列、播放、歌词）
  controls.mjs          共用工具栏、自绘下拉、导入表单、确认框、开源致谢
  ui.mjs                音乐界面与共用设置面板（React，落雪风格）
  film-ui.mjs           影视界面（React：首页分类 / 搜索 / 详情 / 自定义视频控制）
  cinema.css            音乐界面、深色主题、宿主外壳、设置、悬浮播放器与共用样式
  film.css              影视界面 af-* 样式
  client.cjs            浏览器入口（共享播放器、悬浮播放器、槽位/样式注册）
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
test/                  node --test 单元测试（音乐 / 播放器 / 影视 / 适配器 / 版本等）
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

## 使用

### 音乐

1. 点击左侧「音影院」。首次使用没有内置音源，空态页会引导先导入音源；导入并启用后，在搜索框输入歌名、歌手或专辑（停顿 320ms 自动搜索，回车立即搜索），或点击热门推荐 / 热门词。
2. 点结果行播放，列表滚动到底自动加载更多。落雪脚本解析失败时，会在同一脚本支持的其他平台自动匹配同曲换源，成功后在播放条标明实际平台。底部播放条可暂停、切歌、拖动进度、调音量与静音；点击左侧头像打开歌词，右侧按钮打开播放队列。
3. 心形按钮收藏，「收藏」「历史」页可回放；「设置」中可切换音乐音质（取决于当前音源支持的档位）。
4. 在「设置」点「管理音源」进入内嵌管理子页，再点页内的「导入音源」展开导入表单；也可以在设置主菜单直接点「导入音源」自动展开表单。空态页本身同样可以直接导入。支持「本地文件」「在线地址」「粘贴内容」。管理子页列表里可切换当前音源或移除，左上角箭头或 `Esc` 返回设置主菜单。点「导出音源」会下载 `audiocinema-music-sources-YYYYMMDD-HHmmss.json`，完整保留已导入的声明式配置与落雪脚本（含来源地址），不含收藏、历史与播放设置；文件可通过「导入音源」的在线地址、粘贴或本地文件重新导入。
   - **落雪音乐自定义源（`.js`）**：可填在线地址（例如 `https://raw.githubusercontent.com/tfappstore/lx-music-source/main/qingliang/latest.js`；第三方维护地址、可能失效，需自行确认可用性）、选本地脚本或粘贴全文。确认后点「导入音源」。导入后音源卡片有「LX 脚本」徽标，搜索栏出现脚本声明的平台选择。详见 [docs/music-sources.md](docs/music-sources.md)。
   - **声明式配置（`audiocinema-source` JSON）**：填配置文件地址或粘贴/选择 JSON；示例见 `examples/music-source.example.json`（GET）、`examples/music-source-post.example.json`（POST），一次最多导入 20 个。
    - 地址由宿主代为拉取，不受浏览器 CORS 限制；导入成功后可在内嵌音源列表切换当前音源或移除。切换落雪脚本后，旧队列 / 收藏 / 历史中的 LX 曲目播放时会使用当前脚本解析。
5. 播放音乐时可切到工作区或其他面板，音乐继续后台播放；右下角圆形悬浮按钮可拖动，点击展开迷你播放器，进行切歌、暂停、拖动进度、搜歌、切换队列/搜索结果，或点击「打开音影院」返回主面板。可在「设置」关闭该悬浮播放器。
6. 想切到「影视」时，若音乐正在播放会先弹出确认提示；确认后暂停音乐并进入影视。

### 影视

1. 点击顶部切到「影视」。首次使用先导入站点；空态页可直接导入，也可以打开「设置」→「管理站点」进入内嵌管理子页。
2. 在设置内嵌的「站点管理」页点「导入站点」展开导入表单（设置主菜单的「导入站点」也可直接展开；首次使用、站点配置读取中或读取失败时进入管理页会直接展开）。可填 zyfun 站点 JSON / 完整备份的配置文件地址，或直接填一个 CMS 接口地址（自动按 T1 JSON 导入），也可粘贴 / 选 JSON 文件。zyfun 完整备份（顶层 `tbl_site` 数组）可直接导入，示例见 `examples/film-sites.example.json`。T3/T4 等需要脚本解析器的类型会被保留但停用并标明原因。列表里可设当前、停用/启用或移除站点；左上角箭头或 `Esc` 返回设置主菜单。点「导出站点」会下载 `audiocinema-film-sites-YYYYMMDD-HHmmss.json`，保留站点配置、启用状态与当前站点，可通过「导入站点」重新导入或在另一台机器恢复；不含观看历史、收藏与播放进度。
3. 影视首页展示当前站点推荐与最近更新，顶部主分类可横向滚动并吸顶；点击父分类会选首个子分类，子分类可快捷切换，列表滚动到底自动加载下一页。顶部输入片名搜索当前站点或全部启用站点；聚合结果自动去重追加下一页。
   - 从音乐或影视界面打开「设置」都可以直接切换搜索范围和当前站点（需先导入支持的站点；只有一个可用站点时站点选择器禁用）；「导入站点」直接展开内嵌导入表单，「管理站点」进入内嵌列表。这些操作全部在设置面板内完成，不再跳转到独立页面。选择与范围立即生效，刷新后保持。
4. 点海报进详情，选线路与剧集播放。网页型线路若内嵌 `m3u8` 会先嗅探验证再播放。播放中可调进度、快退/快进 10 秒、清晰度/线路、倍速、音量、全屏及上下集；播放器右上角「收起」会暂停并保存进度，底部「继续观看」可恢复，也可从「历史」的条目续看。自动下一集、详情收藏与「收藏」页回看均可用。
5. 若视频正在播放时切回「音乐」，会先确认；确认后停止视频、保存历史并卸载影视界面。

## 版本管理

- 版本号采用 `x.y.z`，从 **0.3.1** 起步，当前版本以 `package.json` / `VERSION` 为准；显示在「设置」面板底部，并同步写入 `package.json`、`VERSION`、`CHANGELOG.md`。
- **每次更新都必须递增版本号**：常规更新执行 `npm run version:patch`；较大的功能更新用 `npm run version:minor`，破坏性变更用 `npm run version:major`。
- 可带更新说明：`npm run version:patch -- --note "修复影视搜索分页"`，脚本自动同步三个版本文件并在 `CHANGELOG.md` 顶部新增记录。
- 需要递增并立即重建客户端时用 `npm run release:patch`（同样提供 `release:minor` / `release:major`）。`npm run build`、`npm run version:check`、`npm test` 都会校验版本文件一致。
- 详细约定见 [AGENTS.md](AGENTS.md)。纯构建产物不单独递增版本号，同一次更新只递增一次。

## 音源与站点配置格式

- 音乐音源：[docs/music-sources.md](docs/music-sources.md)（脚本接口、声明式 JSON 字段、模板语法、限制与本地自测接口）。
- 影视站点：[docs/film-sites.md](docs/film-sites.md)（zyfun 兼容导入形状、T0/T1 适配器字段、线路文本格式、播放形态）。

## 开发

```powershell
npm run build        # 生成 lib/client.js（模块源码 + 两份 CSS + vendor/hls.min.js 内联）
npm test             # node --test：引擎/播放器/界面控件/影视/版本等单元测试
npm run version:check
npm run test:live -- --source <URL|本地.js>  # 可选：真实音源导入→搜索→解析→代理音频流冒烟
node scripts/host-smoke.mjs   # Host 冒烟测试（需本机 DSH runtime 可解析）
```

- 排查桌面端升级后音乐和影视接口同时返回 404 时，将 `DSH_RUNTIME` 设为解包后的宿主运行时目录，`DSH_PROFILE_DEPS` 设为桌面配置目录（如 `$HOME/.dsh/profiles/desktop`），再运行 `node scripts/host-smoke.mjs`。这样可验证宿主与插件实际使用的不同版本依赖。测试使用独立存储，不改动桌面数据。
- 改 `src/client.cjs`、`controls.mjs`、`ui.mjs`、`film-ui.mjs`、`cinema.css`、`film.css` 等前端文件后执行 `npm run build`。DSH 开发时客户端 bundle 热更新需宿主端运行同一份构建监听，或重载插件 / 重启。
- `test:live` 使用内存状态，不访问正式存储、不把测试源写成内置；至少读取到一段有效音频头的流才算通过。支持多个 `--source`、`--providers kw,tx`、`--tracks 2`、`--json`，详见 `npm run test:live -- --help`。第三方脚本失效时会给出平台级失败原因，不要求所有声明平台都成功。
- 仓库内 `.test-results/` 是被忽略的本地验证目录：可放 Playwright 真实浏览器 E2E、独立测试 profile、截图和临时脚本，不作为交付物或发布包内容。真实上游测试还会受本机网络与第三方接口变动影响。

## 已知限制

- 落雪自定义源脚本运行在独立 `worker_threads` 的 `vm` 上下文中（不是进程级强隔离）；仅启用声明了 `musicUrl` 的 `kw/kg/tx/wy/mg` 平台，忽略 `local` 与仅歌词/封面动作。曲库搜索、封面与歌词由插件原生的五平台适配器补齐；上游改版、地区限制或断网时对应平台会失败（网易云常见连接重置），可换平台或音源。热门推荐依赖网易云榜单或镜像可达性，镜像兜底也不可用时会提示失败。
- 声明式音源和第三方落雪脚本的播放地址取决于脚本实现；插件只能验证解析结果并代理媒体流，不保证任意脚本都能长期可用。脚本只读取自身拿到的歌曲字段，不同源支持的平台 / 音质不同。
- 影视适配器只有 T0 XML 与 T1 JSON；zyfun 备份/配置中的其他 type（T3 drpy、xbpq、T4 等）会被保留但停用并说明原因。备份中的 `tbl_analyze`、`tbl_iptv`、`tbl_history` 等其它表不导入。
- `playUrl` 的 `json:` 解析接口、直链与 `.m3u8` 地址拼接可播；网页返回内嵌 `m3u8` 时会嗅探并验证后播放，但依赖额外脚本、加密解析或登录态且页面中无可用媒体地址的线路仍不支持，会给出明确错误。
- DRM（Widevine / FairPlay 等）加密流不支持；普通 HLS（含 `EXT-X-KEY` 密钥重写代理）支持。HLS 优先使用内联 hls.js，环境不支持 MSE 时回退 `<video>` 原生 HLS（如 Safari），两者都不可用会提示。
- 视频解码能力跟随运行环境（桌面版 Electron 支持 H.264/AAC；部分开源 Chromium 构建缺少相应解码器时 HLS 可能因编解码器报错，应改用支持该编码的 Chrome / 桌面端）。
- 第三方音源、站点接口与媒体内容的可用性、内容及授权由使用者自行判断；插件只做配置到请求的映射与本地播放代理。歌曲封面、歌词等只读取接口返回的数据，不执行上游返回的脚本。

## 许可

插件自身代码为 MIT（[LICENSE](LICENSE)）。内置 hls.js 为 Apache-2.0（[vendor/hls.js.LICENSE](vendor/hls.js.LICENSE)）。落雪音乐（lx-music-desktop）为 **Apache-2.0**：本项目移植了其 `musicSdk` 五平台搜索、封面歌词、播放匹配与 `userApi` 自定义源协议语义，相关文件注明出处与修改说明；zyfun（Hiram-Wong/zyfun）为 **AGPL-3.0**：本项目未复制其源码，只按公开的站点配置格式与适配器请求行为做独立兼容实现；网易云 eapi 参数生成方式参考了 NeteaseCloudMusicApi（MIT）。完整声明见 [NOTICE](NOTICE)。

设置面板的「开源致谢」在应用内展示上述项目（以及随包内联的 hls.js）的用途、许可、项目主页与许可证全文链接；如果未来引入 zyfun 或其他 AGPL 源码，分发时应重新评估并遵守相应的源码提供义务。
