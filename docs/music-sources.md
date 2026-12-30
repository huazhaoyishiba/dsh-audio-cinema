# 音乐音源

音影院支持两种音乐音源：

1. **落雪音乐自定义源脚本（LX user API，推荐）**：直接粘贴落雪风格的 `.js` 脚本内容、选择本地 `.js` 文件，或填写脚本的在线地址（如 GitHub raw / jsDelivr / gh-proxy 上的 `latest.js`）。导入时插件会识别出这是脚本、在隔离的 Worker 中执行并等待脚本调用 `lx.send(inited, …)` 声明可用平台与音质；只有声明了 `musicUrl` 的平台才会启用。之后搜索由插件**内置的曲库搜索**完成（移植自 LX Music 2.x 的酷我 `kw`、酷狗 `kg`、QQ 音乐 `tx`、网易云 `wy`、咪咕 `mg` 五个平台接口），拿到歌曲的 `songmid`/`hash` 等信息后调用脚本的 `request` 事件（`action: 'musicUrl'`）取得播放地址，再由宿主代理成音频流。只提供歌词/封面的脚本动作、或带有 `local` 等非音乐平台的声明会被忽略。脚本若同时发送 `updateAlert` 会被静默接受，不影响初始化。详见下文「落雪自定义源脚本」。
2. **音影院声明式配置（audiocinema-source v1）**：一份 JSON 描述「怎么搜、怎么取播放地址、怎么取歌词与封面」，不执行任何用户代码。配置由宿主校验后保存，在「导入音源」里填配置文件地址、粘贴 JSON 或选择 `.json` 文件即可导入。示例文件：
   - `examples/music-source.example.json`：GET 请求、字段直取
   - `examples/music-source-post.example.json`：POST JSON 请求体、模板拼接字段、多平台、`mediaHeaders`

插件会自动区分两种输入：看起来像 JSON 的走 v1 配置校验，看起来像 JS 脚本（含 `globalThis.lx`、`lx.on` / `lx.send` / `lx.request` / `lx.EVENT_NAMES` 等，或 `@name` 元数据加 `musicUrl`/`inited` 特征）的走 LX 运行时；不支持 LX 分享链接里那种 `["http…", {...}]` 形式——请直接填数组里的那个脚本地址。

## 顶层结构

```json
{
  "format": "audiocinema-source",
  "version": 1,
  "id": "my-source",
  "name": "我的音源",
  "description": "可选说明",
  "author": "可选",
  "homepage": "https://example.com/",
  "providers": [{ "id": "default", "name": "平台展示名" }],
  "qualitys": ["128k", "320k"],
  "qualityMap": { "128k": 128000, "320k": 320000 },
  "search": { "...": "见下" },
  "url": { "...": "见下" },
  "pic": { "...": "可选" },
  "lyric": { "...": "可选" }
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `format` | 是 | 固定 `audiocinema-source` |
| `version` | 是 | 固定 `1` |
| `id` | 是 | 小写字母、数字、点、下划线、连字符，1–48 字符；不能以 `builtin` 开头（保留前缀） |
| `name` | 是 | 1–60 字符 |
| `description` / `author` | 否 | 分别 ≤300 / ≤60 字符 |
| `homepage` | 否 | `http(s)://` 地址 |
| `providers` | 是 | 1–24 个平台对象 `{ id, name? }`；`id` 匹配 `[A-Za-z0-9_-]{1,32}` 且不重复 |
| `qualitys` | 是 | 至少一种，取自 `128k`、`320k`、`flac`、`flac24bit`；当前播放音质不被支持时会自动选最接近的档位 |
| `qualityMap` | 否 | 把音质名映射成实际传给接口的码率数字或短字符串（模板变量 `{{br}}` 用）；未提供时 `128k`→`128` 这类取数字部分 |
| `search` | 是 | 搜索接口（列表型） |
| `url` | 是 | 取播放地址接口 |
| `pic` / `lyric` | 否 | 取封面 / 歌词接口 |

一次导入可以是单个配置对象、配置对象数组（最多 20 个），或者把单对象/数组保存成 JSON 文件后填地址导入。形如 `["https://…", {…}]` 的外部脚本链接会被拒绝，直接填其中的配置文件地址即可。

## 请求定义

### search（列表型）

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `url` | 是 | `http(s)://` 地址模板 |
| `method` | 否 | `GET` 或 `POST`；不写时有 `body` 就 POST，否则 GET |
| `headers` | 否 | 请求头对象，值可含模板 |
| `body` | 否 | 对象或字符串（≤8KB），对象里的字符串会递归渲染模板后序列化为 JSON |
| `list` | 是 | 从响应 JSON 取结果数组的路径（空或 `.` 表示响应本身就是数组）；也会先过模板渲染 |
| `map` | 是 | 从每条结果取字段的表达式，见下 |
| `hasMore` | 否 | 布尔。写了就表示「只由这个开关 + 本次有结果」决定还有没有下一页；不写则默认「本次返回条数 ≥ limit 就算还有」。与真实站点分页不符时请显式设置 |

`map` 字段：`id`（必填）、`title`（必填）、`artist`、`album`、`cover`、`duration`。取值结果：
- `id` 或 `title` 为空的那条会被丢弃；最多取前 100 条。
- `duration` 支持秒数、毫秒数值（>100000 按毫秒）与 `mm:ss` 文本。
- `cover` 建议给完整 `http(s)` 地址；相对地址会按搜索请求的 origin 补全。

### url（取播放地址）

同 `search` 的 `url`/`method`/`headers`/`body`，另外：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `result` | 否 | 解析响应 JSON 里最终的媒体地址（`http(s)`，可带自身查询串）。实际使用时应显式填写；省略时取不到媒体地址，播放解析会报错。 |
| `mediaHeaders` | 否 | 拉取媒体流时额外附带的请求头（值可含模板），例如上游 CDN 要求的 `Referer`、`User-Agent` |

### pic / lyric

同 `url` 结构（无 `mediaHeaders` 也可，会被忽略）；`lyric.result` 取出的应是 LRC 文本或纯文本歌词。

## 模板与取值

所有模板使用双花括号 `{{表达式}}`；表达式是**点路径**加可选过滤器：

- 路径：`data.url`、`artist.0.name`（纯数字段表示数组下标）、`track.id`、`item.title`。逐段大小写敏感。
- 过滤器（用 `|` 串联，按顺序执行）：`first`（取数组第一个元素，放在其它转换前）、`url`（`encodeURIComponent`）、`upper`、`lower`、`trim`。例如 `{{keyword|url}}`、`{{singers|first}}`。
- 取值规则（`map.*`、`search.list`、`result`）：**不含** `{{` 时按点路径取值；**含** `{{` 时按模板渲染。数组直接 stringify 会用 ` / ` 连接，对象会取 `name/title/text/value/label/id` 里第一个可用字段。

### 变量上下文

| 位置 | 可用变量 |
| --- | --- |
| `search.url` / `search.headers` / `search.body` | `keyword`（原始关键字，拼进查询串请写 `{{keyword\|url}}`）、`page`、`limit`、`provider` |
| `search.map.*` | 上述变量 + 当前条目对象的所有字段（直接写在顶层，同时也在 `item` 下），例如 `id`、`name`、`singers`、`item.id` |
| `url.*`（含 `mediaHeaders`） | 当前歌曲字段（`id`、`title`、`artist`、`album`、`provider`、`sourceId` 等）+ 保存的原始条目字段（`raw` 展开在顶层）+ `track`（整首歌曲对象）+ `provider`、`quality`、`br` |
| `url.result` | 上述变量 + 响应 JSON 顶层字段（同时作为 `item`），常用 `data.url` 这类路径 |
| `lyric.*` / `lyric.result` | 同 `url` |

> 同一字段名冲突时，响应 JSON 字段（`url.result` 上下文）与 `track`/`provider`/`quality`/`br` 优先生效；歌曲原始字段平铺在顶层，所以 `{{id}}` 在 `url.url` 里就是歌曲 id。为清楚起见推荐写 `{{track.id}}`。

## 出站请求与安全限制

- 所有请求由宿主发出（仅允许 `http://`、`https://`），默认超时 15 秒，可在插件配置 `requestTimeoutMs` 调整；响应体上限 2MB；搜索等 JSON 响应必须能解析。
- 自定义请求头：最多 40 条，名称匹配 `[A-Za-z0-9-]{1,64}`，值 ≤2048 字符且不能含换行。禁止设置 `host`、`content-length`、`connection`、`transfer-encoding`、`upgrade`、`expect`、`keep-alive`、`te`、`trailer`、`cookie`。
- 上游返回非 2xx、超时、非法 JSON、`list` 不是数组时都会转成中文错误提示，不会把上游原始堆栈显示给页面。
- audiocinema-source 配置里没有脚本、正则或表达式求值；只有导入的落雪 JS 脚本会在隔离 Worker 中运行（见下节）。
- 播放地址由宿主解析后换成短时效票据流地址 `/audio-cinema/stream/<id>`，页面拿不到你的 `Authorization` 或签名 URL。流的 `Range` 请求会转发，拖动进度可用。

## 最小自测

如果你的接口返回：

```json
{ "data": { "songs": [{ "id": "1", "name": "测试歌曲", "artist": "测试歌手", "url": "https://cdn.example.com/song.mp3" }] } }
```

那么核心片段就是：

```json
"search": {
  "url": "https://api.example.com/search?k={{keyword|url}}&p={{page}}",
  "list": "data.songs",
  "map": { "id": "id", "title": "name", "artist": "artist" }
},
"url": {
  "url": "https://api.example.com/song/{{track.id}}",
  "result": "data.url"
}
```

「导入音源」表单的地址栏填的是**配置文件本身**的地址（返回上面这种 `audiocinema-source` JSON），不是搜索结果接口。

---

## 落雪自定义源脚本（LX user API）

### 怎么导入

- 在「设置」→「管理音源」内嵌的管理子页点「导入音源」展开表单（设置主菜单的「导入音源」或首次空态页也能展开）。选择「在线地址」，填一个 `http(s)` 地址，返回的是一段 JS 脚本（例如 `https://raw.githubusercontent.com/tfappstore/lx-music-source/main/qingliang/latest.js`），点「导入音源」。这是第三方维护的示例地址，2026-12-29 实测可用，后续可能失效；失效时请更换维护中的源。
- 也可以在「粘贴内容」中输入脚本全文，或在「本地文件」中选择或拖入 `.js` 文件（上限 512 KB），然后点「导入音源」。导入与列表都在同一个设置面板内，不会打开独立管理页。
- 导入成功后音源卡片带「LX 脚本」徽标，名称取脚本头注释里的 `@name`，说明/版本/作者/主页取 `@description`、`@version`、`@author`、`@homepage`；`providers` 与 `qualitys` 由脚本 `inited` 声明的能力与插件支持的平台/音质取交集得到。同一地址（或同内容的脚本文本）重复导入会替换旧条目而不是增加一份。在管理子页可切换当前音源或移除，左上角箭头或 `Esc` 返回设置主菜单。
- 来源地址仅用于回显，脚本本体保存在本机存储域里，GitHub 上的脚本更新后需要在 UI 里重新导入一次。

### 导出与备份

- 在「设置」→「管理音源」点「导出音源」，会下载 `audiocinema-music-sources-YYYYMMDD-HHmmss.json`。文件格式为 `audiocinema-music-backup` v1：`sources` 中逐项保存落雪脚本原始文本（含 `originUrl` / 来源）或完整的 `audiocinema-source` 声明式配置，并记录 `activeSourceId` 与导出时间；不包含收藏、历史、当前音质/音量等播放数据。没有音源时导出按钮禁用。
- 导出的文件可直接在「导入音源」中选择本地 JSON 文件、粘贴内容或填写在线地址重新导入；备份中的当前音源若仍存在会被恢复，否则使用最后导入的音源。单个脚本或配置仍保持原上限，备份文件上限 4 MB（地址拉取与本地选择一致）。备份含脚本源码与配置里的请求头，可能包含敏感信息，请妥善保管。

### 兼容范围

脚本运行在仿落雪 2.x preload 的沙箱里，`globalThis.lx` 提供：

- `EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' }`、`version = '2.0.0'`、`env = 'desktop'`、`currentScriptInfo = { name, description, version, author, homepage, rawScript }`。
- `lx.send('inited', { status: true, sources })`：**每个脚本必须且只能调用一次**；`sources.<平台>.type === 'music'` 且 `actions` 含 `musicUrl` 的平台会被启用。可用平台：`kw`（酷我）、`kg`（酷狗）、`tx`（QQ 音乐）、`wy`（网易云）、`mg`（咪咕）；支持音质为插件支持的 `128k` / `320k` / `flac` / `flac24bit` 与脚本声明音质的交集（脚本额外声明的 `hires`、`atmos`、`master` 等会被忽略）。`local` 平台以及只声明 `lyric`/`pic` 的脚本动作会被忽略。
- `lx.send('updateAlert', { log })` 会被静默接受（不影响初始化），不会弹更新提示。
- `lx.on('request', handler)`：插件只调用 `action: 'musicUrl'`，参数为 `{ source, action: 'musicUrl', info: { type: <音质>, musicInfo: <LX 歌曲对象> } }`。`musicInfo` 包含 `songmid`、`name`、`singer`、`albumName`、`types`、`_types` 等；`kg` 还带顶层 `hash`（以及各档位 `_types[quality].hash`），`mg` 带 `copyrightId`。脚本返回的必须是 `http(s)://` 开头的地址字符串（≤2048 字符），否则报错。
- `lx.request(url, { method, timeout, headers, body, form, formData, follow_max }, callback)`：回调 `(err, resp, body)`，`resp = { statusCode, statusMessage, headers, bytes, raw, body }`；`body` 在响应是 JSON 时已被解析为对象。支持 GET/POST、JSON 对象与字符串 body、`application/x-www-form-urlencoded` 的 `form`、multipart 的 `formData`；超时上限 60 秒（且受插件配置约束），网络错误通过 `err` 返回，非 2xx 的 HTTP 状态不会置 `err`（由脚本自己判断 `resp.body.code`）。
- `lx.utils.crypto.{ md5, randomBytes, aesEncrypt, rsaEncrypt }`、`lx.utils.buffer.{ from, bufToString }`、`lx.utils.zlib.{ inflate, deflate }`；另提供 `console`（仅 warn/error 转到宿主日志）、计时器、`URL`/`URLSearchParams`、`TextEncoder`/`TextDecoder`、`atob`/`btoa`、`AbortController`、`EventTarget`/`Event`、`crypto`（WebCrypto）、`Buffer`、`fetch`、`structuredClone`、`queueMicrotask`。不暴露 `process`、`require`、`document`、Node 文件系统。
- 初始化在独立 `worker_threads` Worker 的 `vm` 上下文中执行（非进程级隔离），初始化超时 20 秒；`musicUrl` 调用超时默认 30 秒；调用失败、脚本抛错、`inited` 缺省或非法都会转成中文错误显示在播放/导入提示里。移除音源或卸载插件时会终止 Worker。

### 搜索与可播放性

- 落雪自定义源只负责「把歌曲换成播放地址」，不提供搜索。插件内置了 LX Music 2.x（Apache-2.0）五个平台的搜索接口移植（`src/music/lx-sdk.mjs`，保留出处声明）：酷我、酷狗、QQ 音乐、网易云、咪咕。在音乐页搜索框输入关键词后，会按当前音源声明的平台去搜；顶部平台下拉可切换。
- 解析播放地址时，如果歌曲的 `types` 里有当前音源不支持的档位会自动降级到最接近的可用音质。
- 切换落雪脚本后，队列、收藏和历史中的落雪曲目会在下次播放时使用当前脚本。声明式 JSON 音源仍按原来的配置播放。
- 同曲换源参考 [落雪的曲目匹配](https://github.com/lyswhut/lx-music-desktop/blob/master/src/renderer/utils/musicSdk/index.js) 与 [播放重试流程](https://github.com/lyswhut/lx-music-desktop/blob/master/src/renderer/core/music/utils.ts)。首选平台解析失败后，插件将歌名和歌手发送到同一脚本支持的其他平台搜索，比较歌手、版本、专辑和时长。已知时长相差超过 5 秒的结果会被排除。每个平台只尝试一首匹配曲目，解析遇到 HTTP 429 会停止。换源后，播放条显示实际平台，原始队列、历史和收藏保持原曲信息。
- 成功解析的地址只缓存在宿主内存中，按音源、平台、曲目和音质区分，最多保存 512 个键，有效期不超过流票据时长或 6 小时。重新导入、删除音源或卸载插件会清空缓存。缓存地址加载失败时自动重新解析一次。逐平台诊断脚本禁用换源和缓存读取，避免误判。
- 手动选曲失败时停留在当前曲目，只显示最近一次播放错误。如果脚本没有提供原因，插件会尝试显示本次解析期间的 HTTP 错误码。所有平台都不可用时仍需等待上游恢复。
- 若某个平台的上游接口被网络环境阻断、改版或要求登录，搜索/解析会返回可读的上游错误（如「网易云音乐请求失败」「QQ音乐搜索失败：…」）。这类问题取决于上游与网络，不是插件配置错误；可换其他平台或其他音源再试。
- 不同自定义源的 `musicUrl` 实现差异很大（有的直连第三方 API，有的先请求远端取线路配置再按 `source` 选择密钥参数）；只要脚本遵循上面的 `lx` 接口即可运行。本插件不支持依赖落雪桌面端主进程内部模块（如直接 `require('electron')`、读取本地数据库）的脚本。

### 真实可用性冒烟

离线单测通过不代表外部音源此刻仍可用。可在仓库根目录指定一个或多个脚本做真实网络冒烟：

```powershell
npm run test:live -- --source https://raw.githubusercontent.com/tfappstore/lx-music-source/main/qingliang/latest.js --providers kw,tx --tracks 2
```

脚本会走完整链路：导入并初始化落雪 Worker → 搜索关键词 → 调 `musicUrl` 解析 → 换取流票据 → 经插件代理读取前 4 KB 并识别音频文件头。它使用内存状态，不改动正式音源列表；至少一首成功即退出码 0，否则退出码 1。部分平台失败不会掩盖成功平台，也不要求源声明的所有平台都可用。`--json` 可用于自动化汇总，`--help` 查看全部参数。
