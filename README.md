# 音影院（dsh-audio-cinema）

DeepSeek Harness 的原生音乐 + 影视插件。一个包、一个入口：安装后左侧边栏出现「音影院」，点进去顶部可切换两个模块——**音乐**（兼容落雪音乐自定义源）和**影视**（兼容 zyfun 站点配置，支持多站点聚合）。不需要注册账号，不依赖官方音乐平台登录，所有收藏、历史、音源/站点配置都只保存在本机。

- 音乐：不再内置任何音源；首次使用请先导入自己的音源。支持两种自定义音源——**落雪音乐自定义源脚本（`.js`，在线地址 / 粘贴 / 选文件，兼容 `lx.send(inited)`、`lx.on('request')`、`lx.request`、`lx.utils`）** 和音影院声明式 JSON 配置；带搜索分页（LX 音源走插件内建的酷我 / 酷狗 / QQ / 网易云 / 咪咕曲库搜索）、播放队列、音质切换、歌词、封面、收藏/历史与流代理。切到工作区或其他面板时会继续后台播放，回到音影院后队列与进度保持不变；离开插件时右下角会显示“回到音影院”悬浮返回组件（可在设置中开关，见下）。
- 影视：支持导入 **zyfun 完整备份（`tbl_site`）** 或 zyfun 风格的站点配置（配置文件地址 / 粘贴 / 选文件，也可直接填一个苹果 CMS 接口地址），当前实现 **T0 XML** 与 **T1 JSON** 两类适配器，请求参数（T1 `ac=detail`、T0 `ac=list` 搜索等）与 zyfun 的适配器对齐，并兼容其 `playUrl`（`json:` 接口解析 / 地址拼接）；带站点搜索、详情、多线路/剧集选择、直链与 HLS 播放、续看进度、收藏/历史。
- 同一份样式、状态与播放器都在插件内部完成，不修改 DSH 核心代码。

## 界面

两个模块共用浅绿背景、白色内容区和顶部菜单。左侧切换「音乐」与「影视」，中间搜索，右侧进入「收藏」「历史」「音源 / 站点」和「设置」。再次点击当前菜单项或已选中的模块可返回搜索。窄窗口会将搜索框移至第二行。

| 音乐 | 影视 |
| --- | --- |
| 搜索框内可选平台，列表按歌曲、歌手、专辑、时长分列。底部播放条提供切歌、进度、音量、歌词和队列。 | 搜索框内可选当前站点或全部站点。点击海报进入详情，选择线路和剧集。视频画布保留黑底。 |

右上角「设置」可以调整音乐音质和工作区悬浮返回开关，也可导入或管理音源。支持按 Esc 或点击遮罩关闭，使用 Tab 在面板内循环移动焦点。

音乐界面是参考落雪音乐桌面端布局**独立实现**的样式（绿白主题、圆角白卡片、顶部菜单与底部播放条），图标为自绘 SVG。落雪音乐桌面端（lx-music-desktop）的许可为 **Apache-2.0**：插件移植了其五个平台的曲库搜索请求/解析规则，并参考了同曲匹配与换源流程（`src/music/lx-sdk.mjs`、`src/music/lx-runtime.mjs` 中的协议语义）并保留出处声明，未拷贝界面源码。zyfun 的许可为 **AGPL-3.0**：插件没有复制其源码，只按它公开的数据格式与接口行为做了独立兼容实现（`src/film/`）。

**宿主外壳配色**：进入音影院后，DSH 原生左侧栏与窗口顶部标题栏条会跟随音影院的绿白主题（面板挂载时给 `body` 加 `audio-cinema-host-theme`，用 `!important` 覆盖被主题层写在 `body` 行内样式上的 `--dsw-specific-sidebar-fill`、`--dsw-alias-interactive-bg-hover` 等 token；宿主为暗色主题时改用深绿变体）。切回会话或其他面板时组件卸载、类被移除，外壳恢复宿主原主题。

## 架构

```
浏览器侧（lib/client.js，单文件 bundle，挂载到 DSH main 面板）
   ├─ 入口壳：client.cjs（插件作用域内的共享播放器 + 面板级 React 根组件 CinemaPanel；切面板不销毁播放器）
   ├─ 共用控件：controls.mjs（顶部菜单、搜索和导入表单）
   ├─ 音乐 UI：ui.mjs（React 组件，订阅 player.mjs 的外部 store）
   ├─ 影视 UI：film-ui.mjs（React 组件，ref 挂载常驻 <video>，内联 hls.js）
   └─ 播放控制：player.mjs（<audio>、队列、解析、歌词；保持框架无关，实例由插件入口持有）
          │  ctx.remote.cinema.*   （dsh-typert-protocol / remotes）
          ▼
Host 侧（src/host.mjs，custodian 插件入口）
   ├─ 音乐引擎 engine.mjs、source-schema.mjs、template.mjs、upstream.mjs
   │    └─ 落雪脚本运行时 music/lx-runtime.mjs、music/lx-worker.mjs；五平台曲库搜索 music/lx-sdk.mjs
   ├─ 影视引擎 film/engine.mjs、film/adapters/{t0-xml,t1-json}.mjs、film/cms.mjs、film/m3u8.mjs
   ├─ 持久化：dsh-storage-domain 两个域（音乐 audio_cinema / 影视 audio_cinema_film）
   └─ 媒体代理：ctx.webServer 注册
         /audio-cinema/stream/*       音乐流（带票据，转发 Range 与媒体请求头）
         /audio-cinema/film/play/*    影视直链 / HLS 主列表（按需重写）
         /audio-cinema/film/part/*    HLS 子列表、分片与密钥（临时 token）
```

- **左侧入口**：向 `sidebar.panellist` 注册 `id: 'audio-cinema'`、`label: '音影院'` 的图标项；页面本体注册到 `main` slot 的同名 key。`main` 是 keyed slot，切到工作区时 CinemaPanel 会卸载；共享的 `player` 和 `<audio>` 由插件入口 `client.cjs` 的注入作用域持有，面板重新挂载时复用同一实例，因此音乐继续播放且进度不丢。只有插件被停用/卸载时作用域清理才停止音频。不改动 DSH 自带的侧栏品牌区与设置入口。
- **悬浮返回组件**：向 `shell.overlay` 注册一个插件作用域的浮层组件，只在当前活动面板不是音影院且用户开启“悬浮返回”时渲染右下角圆形图标按钮（不显示文字，保留悬停提示与读屏标签），点击通过宿主布局 API `selectPanel('audio-cinema')` 回到主面板（不会重建播放器）。开关位于音乐与影视共用的设置面板，两者共用插件作用域状态，并写入浏览器 `localStorage`（键 `audio-cinema.workspace-return-widget`，默认开启，关闭后写入 `0`）；关闭后工作区不渲染浮层，仍可从侧栏“音影院”进入。
- **RPC 方法**（命名空间 `cinema`）：`state / action / search / resolve / lyric`（音乐）与 `filmState / filmAction / filmSearch / filmDetail / filmPlay`（影视），入参由 `src/protocol.mjs` 统一校验并限制长度。
- **落雪自定义源脚本怎么跑**：LX Music 的自定义源是一段只实现 `musicUrl/lyric/pic`（没有搜索）的 JS 脚本。音影院在独立的 `worker_threads` Worker 的 `vm` 上下文里执行导入的脚本（不暴露 `process`/`require`/文件系统），提供与落雪 2.x preload 一致的 `globalThis.lx` 接口；脚本里的 `lx.request` 回调由主线程用统一 fetch 边界执行。搜索这一步由插件内置的五个平台曲库接口补足，脚本返回的播放地址再经宿主票据代理成同源流。纯声明式的 `audiocinema-source` JSON 配置仍然支持，不执行代码。
- **媒体代理**：浏览器不直接访问第三方媒体地址，所有出站请求由宿主发起；播放地址用短时效票据/随机 id 换流，避免把用户配置里的请求头或签名地址暴露给页面。HLS 播放列表和子列表里的 `URI`（子列表、分片、初始化段、`EXT-X-KEY` 密钥）统一改写到同源 `/audio-cinema/film/part/*` 再取回，兼容只认特定 Referer/UA 或 CORS 受限的源。
- 宿主同时兼容 DSH 0.1.5-rc.1 时代与 0.4.0-rc.1 的 `webServer.register`（后者直接返回 `Response`，前者走 Node `req/res` 处理器）。

## 目录

```
src/
  host.mjs              宿主插件：注册 RPC + 媒体路由 + 持久化
  protocol.mjs          RPC 入参校验、常量、共享表单
  engine.mjs            音乐引擎（音源、搜索、解析、歌词、收藏/历史/队列）
  music/
    lx-runtime.mjs      LX 脚本元数据、能力归一、Worker 生命周期与出站请求
    lx-worker.mjs       在 Worker + vm 里运行脚本、模拟落雪 lx 接口
    lx-playback.mjs     同曲匹配、平台切换、播放地址内存缓存
    lx-sdk.mjs          移植自 LX Music 的 kw/kg/tx/wy/mg 五平台曲库搜索
  source-schema.mjs     audiocinema-source 校验与归一化
  template.mjs          {{路径}} 模板与取值
  upstream.mjs          出站请求（超时/大小上限/错误语义）
  player.mjs            浏览器音乐播放控制器（<audio>、队列、歌词解析）
  controls.mjs          音乐和影视共用的顶部菜单与导入表单
  ui.mjs                音乐界面（React，落雪风格）
  film-ui.mjs           影视界面（React，zyfun 风格，沿用 af-* 类名）
  cinema.css            音乐主题、宿主主题与影视挂载容器样式
  film.css              影视界面 af-* 样式
  client.cjs            浏览器入口（单个 React 根 / 播放器创建与销毁 / ctx.remote 调用）
  film/
    engine.mjs          影视引擎（站点、搜索、详情、播放、历史/收藏、状态机）
    cms.mjs             苹果 CMS 公共工具（取文本、拆线路）
    adapters/t0-xml.mjs T0 XML 适配器
    adapters/t1-json.mjs T1 JSON 适配器
    m3u8.mjs            HLS 播放列表重写
lib/client.js           构建产物（src/client.cjs 入口 + UI/播放器源码 + hls.js 内联成单文件）
vendor/hls.min.js       HLS.js 1.x（Apache-2.0，见 vendor/hls.js.LICENSE）
examples/              可导入的示例配置
docs/                  音源与影视站点格式说明
test/                  node --test 单元测试（音乐引擎 / 播放器 / 影视引擎与适配器）
scripts/build.mjs      构建 lib/client.js；scripts/host-smoke.mjs 为 Host 冒烟测试
scripts/version.mjs    版本号校验与自动递增（同步 package.json / VERSION / CHANGELOG.md）
scripts/link-dsh.mjs   本地开发时把 peerDependencies 软链到本机 DSH runtime（不要随包发布）
```

## 安装

发布产物是 `dist/dsh-audio-cinema-<version>.tgz`（`npm pack` 生成，内含构建好的 `lib/client.js`，使用者不需要再 install 依赖）。

- **DSH 桌面端**：把 tgz 当作本地插件安装，与现有本地插件（如 dsh-roundtable-theater）方式一致——profile 的 `package.json` 里 `dependencies` 加一条 `"dsh-audio-cinema": "file:<tgz 绝对路径>"`，`dsh.profile.bundles` 数组追加 `"dsh-audio-cinema"`，随后在 profile 目录完成依赖安装并重启桌面端。左侧边栏出现「音影院」即安装成功。
- **独立测试 profile**：设置 `DSH_HOME` 指向临时目录，用 CLI 起一个独立 web profile（不要用 desktop 名字，桌面端独占它），把包解到该 profile 的 `node_modules/dsh-audio-cinema`，并在 profile `package.json` 的 `dsh.profile.bundles` 里追加包名后重启。

依赖：Node ≥ 22；DSH runtime ≥ 0.1.5-rc.1（在 0.4.0-rc.1 桌面运行时上验证）。

## 使用

### 音乐

1. 点击左侧「音影院」。首次使用没有内置音源，空态页会引导先导入音源；导入并启用后，在搜索框输入歌名、歌手或专辑回车，或点热门词搜索。
2. 点结果行播放。落雪脚本解析失败时，插件会在该脚本支持的其他平台搜索同一首歌，成功后在播放条标明实际平台。底部播放条可暂停、切歌、拖动进度和调节音量，右侧按钮打开歌词与播放队列。
3. 心形按钮收藏，「收藏」「历史」页可回放；在右上角「设置」里切换音乐音质（取决于当前音源支持的档位）。
4. 在「设置」里点「导入音源」，或打开右上角「音源」页。可通过「本地文件」「在线地址」或「粘贴内容」导入，支持拖放文件。
   - **落雪音乐自定义源（`.js`）**：在地址栏填脚本的在线地址（例如 `https://raw.githubusercontent.com/tfappstore/lx-music-source/main/qingliang/latest.js`；该地址为第三方维护，2026-12-29 实测可搜索并解析酷我/QQ 音频，后续是否可用取决于维护者与上游），也可选择本地脚本或粘贴脚本全文。确认后点「导入音源」。导入后音源卡片有「LX 脚本」徽标，搜索栏右侧出现脚本声明的平台下拉。落雪分享链接 `["url", {...}]` 不被当作配置，请只填其中的 URL。详见 [docs/music-sources.md](docs/music-sources.md)。
   - **声明式配置（`audiocinema-source` JSON）**：填配置文件地址或粘贴/选择 JSON；示例见 `examples/music-source.example.json`（GET）、`examples/music-source-post.example.json`（POST），一次最多导入 20 个。
   - 地址由宿主代为拉取，不受浏览器 CORS 限制。导入成功后可在音源列表里切换当前音源或移除。
5. 播放音乐时可切到工作区或其他面板，音乐在后台继续播放；回到「音影院」后播放条、歌词、队列和进度都保持原样，可继续暂停/切歌。切到「影视」仍按原设计暂停音乐。
6. 「悬浮返回」：默认开启。切到工作区时，页面右下角悬浮圆形图标按钮（仅图标、无文字，悬停时提示“回到音影院”），点一下即可回到插件，后台播放不中断；不喜欢可在音乐或影视的「设置」里关闭，关闭后工作区不再出现悬浮按钮（仍可从左侧「音影院」入口进入），偏好仅保存在本机浏览器并可跨刷新记住。

### 影视

1. 在顶部切到「影视」。首次使用可直接导入站点，之后从右上角「站点」进入管理页。
2. 「站点」页：填 zyfun 站点 JSON 或完整备份的配置文件地址，或直接填一个站点接口地址（自动按 T1 JSON 导入），或粘贴/选择 JSON 内容——zyfun 导出的完整备份（顶层 `tbl_site` 数组）可直接粘贴或选文件。示例见 `examples/film-sites.example.json`。T3/T4 等需要脚本解析器的类型会被保留但停用并标明原因。
3. 在顶部搜索框输入片名搜索当前站点；点卡片进详情，先选线路再选剧集播放。直链走原生播放；HLS 由 hls.js 播放，宿主代拿列表与分片。
4. 播放中可点左上角返回键回到详情/列表并保留进度，之后从「历史」里「继续观看」；详情页心形收藏。

## 版本管理

- 版本号采用 `x.y.z`，从 **0.3.1** 起步，当前版本以 `package.json` / `VERSION` 为准；显示在「设置」面板底部，并写入 `package.json`、`VERSION`、`CHANGELOG.md` 顶部。
- **每次更新都必须递增版本号**：常规更新执行 `npm run version:patch`（从 `0.3.1` 起依次为 `0.3.2 → 0.3.3…`）；较大的功能更新用 `npm run version:minor`，破坏性变更用 `npm run version:major`。
- 可以带更新说明：`npm run version:patch -- --note "修复影视搜索分页"`；脚本会自动同步三个版本文件并在 `CHANGELOG.md` 顶部新增一条记录。
- 需要递增并立即重建客户端时用 `npm run release:patch`（同样提供 `release:minor` / `release:major`）。`npm run build`、`npm run version:check`、`npm test` 都会校验版本文件是否一致，不一致会直接报错。
- 详细约定见 [AGENTS.md](AGENTS.md)。纯构建产物不单独递增版本号，同一次更新只递增一次。

## 音源与站点配置格式

- 音乐音源：`docs/music-sources.md`（完整字段、模板语法、限制、一个可本地自测的最小接口）
- 影视站点：`docs/film-sites.md`（zyfun 兼容的导入形状、T0/T1 适配器字段、线路文本格式、支持的播放形态）

## 开发

```powershell
npm run build        # 生成 lib/client.js（src/* + vendor/hls.min.js 内联）
npm test             # node --test：引擎/播放器/影视单元测试
npm run test:live -- --source <URL|本地.js>  # 可选：真实音源导入→搜索→解析→代理音频流冒烟
node scripts/host-smoke.mjs   # Host 冒烟测试（需本机 DSH runtime 可解析）
```

- 改 `src/client.cjs`、`controls.mjs`、`ui.mjs`、`film-ui.mjs`、`cinema.css` 等前端文件后执行 `npm run build`；DSH 开发时客户端 bundle 热更新需宿主端在跑同一份构建监听（或重启）。
- `scripts/link-dsh.mjs` 只用于在源码仓库里 local link DSH runtime（已链接的 peerDependencies 会被写入 `node_modules`，不要提交或打进发布包）。
- `test:live` 不访问插件正式存储、不把测试源写进内置列表；至少读取到一段带有效音频头的流才算通过。支持多个 `--source`、`--providers kw,tx`、`--tracks 2`、`--json`，详见 `npm run test:live -- --help`。第三方脚本失效时它会给出平台级失败原因，不会要求所有平台都成功。
- 端到端（可选）：仓库外的 `.test-results/e2e.mjs`、`.test-results/e2e-film.mjs` 用 Playwright 驱动独立测试 profile 验证音乐/影视全链路（含真实上游与本地 fixture），它们依赖测试环境的 profile 与端口，不作为交付产物。

## 已知限制

- 落雪自定义源脚本在独立的 `worker_threads` Worker 里、经 `vm` 上下文执行（不是进程级强隔离）；只启用 `music` 类型且提供 `musicUrl` 的平台（`kw/kg/tx/wy/mg`），忽略 `local` 与仅歌词/封面动作。搜索、封面与歌词由插件原生的五平台适配器补齐，不要求脚本自身声明 `lyric`/`cover` 动作；历史或收藏里缺失的封面会在播放取得歌词时回填并保存（实测环境里酷我、酷狗、QQ、咪咕可用，网易云受网络环境影响）。上游改版或断网时对应平台会失败，可换平台或换源。
- 影视适配器目前只有 T0 XML 与 T1 JSON；zyfun 备份/配置里其他 type（T3 drpy/xbpq、T4 等）会被导入但标记「暂不支持」并停用。`playUrl` 的 `json:` 解析接口与直链/`.m3u8` 地址拼接可播；拼接后返回网页、需要嗅探或脚本解析的线路暂不支持，会给出明确提示。备份中的 `tbl_analyze`、`tbl_iptv`、`tbl_history` 等其它表不导入。
- DRM（Widevine/FairPlay 等）加密流不支持；普通 HLS（含 `EXT-X-KEY` 密钥重写代理）支持。
- HLS 播放优先使用内联 hls.js；环境不支持 MSE 时回退到 `<video>` 原生 HLS（如 Safari），两者都不可用会给出明确错误。媒体解码能力跟随 Electron/Chromium（H.264/AAC 在桌面版 Electron 可用）。E2E 开源 Chromium 不含 H.264/AAC 解码器，所以自动化里只验证了 HLS 代理链路与直链 WebM 播放。
- 第三方音源/站点接口的可用性、内容与授权由使用者自行判断；插件只做配置到请求的映射与本地播放代理。

## 许可

插件代码 MIT。内置 HLS.js 为 Apache-2.0（`vendor/hls.js.LICENSE`）。落雪音乐（lx-music-desktop）为 **Apache-2.0**：本项目移植了其 `musicSdk` 五平台搜索与 `userApi` 自定义源接口语义，相关文件头已注明出处并随包附 `NOTICE`。zyfun（Hiram-Wong/zyfun）为 **AGPL-3.0**：本项目未复制其源码，只按其公开的站点配置格式与适配器请求行为做了独立兼容实现；非商用不免除 AGPL 的源码提供义务，若你分发本插件，请自行确认合规。详见 `NOTICE`。
