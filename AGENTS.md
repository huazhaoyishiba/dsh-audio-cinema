# 项目约定

## 版本号（每次更新必须递增）

- 版本号从 **0.3.1** 起步，当前版本以 `package.json` / `VERSION` 为准。每一次更新（界面、功能、修复、文档、配置等）都必须递增版本号，默认在交付前执行 `npm run version:patch`；大改动可用 `npm run version:minor`，破坏性改动用 `npm run version:major`。
- 常规更新示例：`npm run version:patch -- --note "修复影视搜索分页"`（也可以先设置环境变量 `VERSION_NOTE`）。常规递增每次加一个 patch 版本，从 `0.3.1` 起依次为 `0.3.2`、`0.3.3`……不得跳回或复用旧版本号。
- 递增脚本会同步更新 `package.json`、`VERSION`、`CHANGELOG.md`，禁止只手改其中一个文件。
- 纯构建产物（`lib/client.js`）随对应版本一起重建，不单独递增版本号；同一次更新只递增一次。
- 交付前执行 `npm run version:check`（`npm run build` 与 `npm test` 也会校验版本一致性）。
