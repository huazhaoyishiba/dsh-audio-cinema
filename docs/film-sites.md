# 影视站点配置（zyfun 风格导入）

「音影院 · 影视」按 zyfun 的开源播放器行为做兼容：可以导入 zyfun 的**完整数据库备份**（顶层 `tbl_site` 数组）或一份列出若干站点的 JSON，每个站点给接口地址与适配器类型。当前版本只实现 **T0 XML** 与 **T1 JSON**（苹果 CMS 风格的接口），请求参数与 zyfun 的 T0/T1 适配器一致；其他类型会被导入但标记「暂不支持」并保持停用，不参与搜索。插件没有拷贝 zyfun 的 AGPL 源码，是按公开的数据格式与接口行为自行实现的兼容层。

## 导入入口

- 从音乐或影视页面打开「设置」，点「管理站点」进入内嵌管理子页，再点「导入站点」展开表单；设置主菜单的「导入站点」或首次使用的空态页也可展开导入。没有站点、配置尚在读取或读取失败时，这两个设置入口始终可点，进入管理子页会直接展开表单（读取失败时保留错误说明和「重试」）；已有站点时进入管理只展示列表。可填配置文件地址（如 `https://example.com/film-sites.json`），也可直接填一个站点接口地址（自动识别为 T1 JSON）；或在文本框粘贴 JSON，或选择本地 JSON 文件（zyfun 备份一般是导出得到的 `.json`）。导入后在同一个管理子页内设当前、停用/启用或移除站点。
- 在同一个内嵌管理页点「导出站点」会下载 `audiocinema-film-sites-YYYYMMDD-HHmmss.json`（`format: "audiocinema-film-sites"`，`version: 1`），包含每个站点的 `id`、`name`、`api`、`playUrl`、`search`、`group`、`type`、`ext`、`categories` 与 `isActive`，并记录 `currentSiteId` 和导出时间；不包含观看历史、收藏与播放进度。备份可通过「导入站点」重新导入或迁移到另一台机器，同 id 站点会更新而不会重复追加，停用状态与可用的当前站点会一并恢复；没有站点时按钮禁用。
- 示例见 `examples/film-sites.example.json`。
- 配置文件必须能经 `http(s)` 直接取到；最大 1MB。

## 支持的 JSON 形状

```jsonc
// 0) zyfun「数据备份 / 完整导出」：表名 → 行数组，站点在 tbl_site（其余表忽略）
{ "tbl_site": [ { "id": "0b62…", "key": "dr_qq", "name": "🀄腾讯(官)", "api": "https://…", "type": 1, "isActive": 1 } ],
  "tbl_setting": [ … ], "tbl_analyze": [ … ] }
// 外层带 data / db 包装（{ "data": { "tbl_site": [...] } }）也接受

// 1) zyfun 常见的顶层数组
[ { "name": "站点 A", "api": "https://…/provide/vod/", "type": 1 } ]

// 2) zyfun 配置包
{ "site": [ { "name": "站点 A", "api": "https://…/provide/vod/", "type": 1 } ] }
{ "sites": [ ... ] }          // 也接受
{ "data": { "site": [ ... ] } } // 外层带 data 的导出格式

// 3) 单个站点对象
{ "name": "站点 A", "api": "https://…/provide/vod/", "type": 1 }
```

## 站点字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `api` | 是 | 站点接口根地址（`api` 或 `url` 二选一写法都接受；仅允许 `http(s)`，≤2000 字符）。例如 `https://cms.example.com/api.php/provide/vod/` |
| `name` | 否 | 展示名，≤60 字符；不填用接口主机名 |
| `type` | 否 | 适配器编号，默认 `1`；数字或数字字符串（`"1"`）都接受。`0` = T0 XML，`1` = T1 JSON；其他值会按不支持处理 |
| `search` | 否 | 设为 `false`/`0`/`"0"` 时该站点不参与搜索（仍可手动切换查看）。默认开启；也接受 `searchable` 别名 |
| `isActive` | 否 | zyfun 备份里的启用状态（`true/false`、`1/0`、`"1"/"0"`）。导入时原本停用的站点保持停用；不支持的 type 一律停用 |
| `group` | 否 | 分组名，≤40 字符，仅展示/整理用 |
| `categories` | 否 | 分类字符串（zyfun 字段），本版本只保存展示，不做分类筛选 |
| `playUrl` | 否 | 站点级播放地址，zyfun 兼容字段：`json:` 前缀走解析接口（见下「播放与代理」）；`http(s)` 前缀与剧集播放值拼接后尝试嗅探；本版本不做 webview 播放 |
| `ext` | 否 | zyfun 扩展配置（字符串或对象，序列化后最多 4000 字符）；T0/T1 不需要它 |

`id` 由接口地址与名称生成；同一站点重复导入不会产生多个可用项。接口地址本身不会在页面暴露（搜索、详情、播放全部由宿主代发）。

## 适配器行为

### T1 JSON（type = 1，默认）

请求形如：

| 用途 | 实际请求 |
| --- | --- |
| 列表/分类（详情页分类展示可选） | `GET <api>?ac=list`，读取 `class[]` 的 `type_id` / `type_name` |
| 搜索 | `GET <api>?ac=videolist&wd=<关键字>&pg=<页码>` |
| 详情 | 先 `GET <api>?ac=detail&ids=<vod_id>`（与 zyfun 一致）；没有结果再回退 `?ac=videolist&ids=<vod_id>` |
| 缺图补全 | 搜索结果缺少封面时，用 `?ac=detail&ids=<id1,id2,…>` 批量取详情补全 `vod_pic`（失败不影响搜索） |

响应读取字段（兼容常见别名）：

- 列表项：`vod_id`/`id`、`vod_name`/`name`、`vod_pic`/`pic`、`vod_remarks`/`note`、`vod_year`（4 位数字）、`type_name`/`type`。
- 搜索分页：`pagecount` / `page_count` 大于当前页就继续；没有该字段时按本次结果 ≥20 条判断。`total` 用于显示总数。
- 详情：除上述外还有 `vod_content` / `vod_blurb` / `des`（简介，去 HTML 后 ≤900 字）、`vod_play_from` 与 `vod_play_url`（线路与剧集）。
- JSON 前后允许有空白/BOM，解析失败时会尝试截取第一个 `{` 到最后一个 `}`。

### T0 XML（type = 0）

按 zyfun 的 T0 适配器使用苹果 CMS 的 XML 参数，响应为 `<rss><list><video>…`（分类 `<class><ty>`）：

| 用途 | 实际请求 |
| --- | --- |
| 分类 | `GET <api>?ac=class`（失败回退 `ac=list`） |
| 搜索 | `GET <api>?ac=list&wd=<关键字>&pg=<页码>`（失败或空结果时回退 `ac=videolist`） |
| 详情 | 先 `GET <api>?ac=detail&ids=<vod_id>`；没有结果再回退 `?ac=videolist&ids=<vod_id>` |

适配器把 XML 解析成与 T1 相同的列表/详情模型（`<video>` 的 `id/name/pic/note/year/type/des`，线路取 `<dl><dd flag="线路名">` 的文本）。

### 线路与剧集文本

`vod_play_from` 与 `vod_play_url` 用苹果 CMS 约定编码：

```
vod_play_from: "线路一$$$线路二$$$线路三"
vod_play_url:  "第1集$https://cdn.example.com/1.m3u8#第2集$https://cdn.example.com/2.m3u8$$$正片$https://cdn.example.com/movie.mp4$$$"
```

- `$$$` 分隔线路，`#` 分隔每集的「名称$地址」；没有名称的条目自动命名「第N集」。
- 一般情况下把相对地址解析为接口域名下的 `http(s)` 地址，其他协议（`javascript:` 等）丢弃；无效线路会被忽略。
- 站点配置了 `playUrl` 时，不带协议的剧集播放值（如 `token=abc`、`/play/xyz`）会**原样保留**到播放阶段，交给 `playUrl` 规则处理，与 zyfun 的做法一致。
- 地址可以是直链（`.mp4`、`.webm` 等）也可以是 HLS（`.m3u8`）；服务端重定向后也会按最终地址判断类型。

## 播放与代理

1. 先把剧集播放值转成真实地址（对应 zyfun T0/T1 `playUrl` 规则）：
   - 已经是 `http(s)` 地址：原样使用（绝大多数直接给直链或 m3u8 的站点不需要 `playUrl`）。
   - `playUrl` 以 `json:` 开头：请求「去掉 `json:` 的地址 + 播放值」，读返回 JSON 的 `url`（兼容 `data.url`）作为真实地址；失败或没有可用地址则报错。
   - `playUrl` 是 `http(s)` 地址（无 `json:` 前缀）：把播放值拼到 `playUrl` 后面（`playUrl + 播放值`，与 zyfun 的 `parse:1` 拼接方式一致），后续按媒体探测判断；如果返回的是网页或 JSON，会明确提示这条线路需要播放解析器嗅探、当前暂不支持，请换直链/HLS 线路。
   - 没有 `playUrl` 且播放值不是 `http(s)`：报错并说明需要解析器。
2. 宿主看真实地址路径的扩展名：`.m3u8` 判为 `hls`，常见媒体扩展名（mp4/webm/mkv/ts/flv/mov 等）判为 `direct`；都没有命中时再发一次带 `Range: bytes=0-511` 的探测请求（跟随重定向，8 秒超时），依据最终地址和 `Content-Type` 判断：含 `mpegurl` 为 `hls`；`text/html` 或 `application/json` 视为网页/接口响应，报「需要播放解析器嗅探」错误而不是把网页当视频；其余按 `direct` 处理。
3. 页面拿到的是 `/audio-cinema/film/play/<id>/master.m3u8`（HLS）或 `/audio-cinema/film/play/<id>/media`（直链），`<id>` 一次有效、短时效。
4. 直链：宿主用 `fetch` 代理流，透传/转发 Range（206 分段返回）、`Content-Type`、`Content-Length`、`Content-Range`、`Accept-Ranges` 等头，播放器可拖动。
5. HLS：宿主取回主播放列表或子列表，把其中所有相对/绝对 `URI`（子列表 `#EXT-X-STREAM-INF` 下一行、`#EXT-X-MEDIA` 等标签的 `URI=`、分片的单独一行、`EXT-X-KEY` 密钥、`EXT-X-MAP` 初始化段）按列表最终地址解析后改写为同源的 `/audio-cinema/film/part/<id>/<token>`；子列表同样做法，分片与密钥按原字节流代理。播放器只需请求 `http://127.0.0.1:<DSH 端口>/audio-cinema/film/...`，无需第三方站点开 CORS。
6. 会拒绝非 `http(s)` 的目标地址，防止代理被当作任意协议读取器。

播放舞台是原生 `<video>` + hls.js（仅 HLS 时加载使用，直链直接喂给 `<video>`）。点「收起播放器」会暂停并收起舞台，列表底部出现「正在播放 · 片名 · 剧集」信息条，点「继续观看」可回到舞台从当前进度继续；播放进度同时写入历史，「历史」页的条目也能从上次位置续看。

## 不支持的类型

导入时 `type` 为 0 与 1 之外的站点（如 zyfun 常见的 T3 drpy/xbpq、T4 插件类，包括 zyfun 的 14/15/16/17 等新类型）会被保留在站点列表中但 `isActive = false`，尝试启用会提示「暂不支持」。需要脚本执行的解析型站点无法仅凭接口地址适配，后续版本再按需实现。zyfun 备份中的 `tbl_analyze`、`tbl_iptv`、`tbl_setting`、`tbl_history`、`tbl_star` 等表目前不导入。

## 安全与限制

- 站点接口响应正文上限 4MB；媒体流按块转发不整体缓存在内存。
- 接口返回的错误消息只在匹配失败语义时透出；页面只收到宿主整理后的错误提示。
- 你导入的站点接口内容、片源是否可用与是否拥有播放授权由你自行判断；插件只做请求转发、线路解析与播放代理。
