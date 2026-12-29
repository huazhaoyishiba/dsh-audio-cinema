import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 版本号唯一来源是 package.json；VERSION 与 CHANGELOG.md 由这里同步和校验。
const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const BUMP_KINDS = new Set(['patch', 'minor', 'major']);

export function parseVersion(version) {
  if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) {
    throw new Error(`版本号格式无效：${JSON.stringify(version)}（应为 x.y.z，如 0.3.1）`);
  }
  return version.split('.').map(Number);
}

export function nextVersion(version, kind = 'patch') {
  if (!BUMP_KINDS.has(kind)) throw new Error(`未知的递增类型：${kind}（可选 patch / minor / major）`);
  const [major, minor, patch] = parseVersion(version);
  if (kind === 'major') return `${major + 1}.0.0`;
  if (kind === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** 校验 package.json、VERSION、CHANGELOG.md 顶部版本完全一致，返回当前版本。 */
export async function checkVersion(rootDir = PROJECT_ROOT) {
  const packagePath = resolve(rootDir, 'package.json');
  const versionPath = resolve(rootDir, 'VERSION');
  const changelogPath = resolve(rootDir, 'CHANGELOG.md');
  let pkg;
  try {
    pkg = JSON.parse(await readFile(packagePath, 'utf8'));
  } catch (error) {
    throw new Error(`无法读取 package.json：${error.message}`);
  }
  parseVersion(pkg.version);

  let fileVersion;
  try {
    fileVersion = (await readFile(versionPath, 'utf8')).trim();
  } catch {
    throw new Error('缺少 VERSION 文件，请运行 npm run version:patch 生成');
  }
  if (fileVersion !== pkg.version) {
    throw new Error(`版本不一致：package.json=${pkg.version}，VERSION=${fileVersion}。请使用 npm run version:patch 统一递增，不要手改单个文件`);
  }

  let changelog;
  try {
    changelog = await readFile(changelogPath, 'utf8');
  } catch {
    throw new Error('缺少 CHANGELOG.md，请运行 npm run version:patch 生成');
  }
  const top = changelog.match(/^## \[([^\]]+)\]/m);
  if (!top) throw new Error('CHANGELOG.md 缺少形如 "## [x.y.z] - YYYY-MM-DD" 的版本标题');
  if (top[1] !== pkg.version) {
    throw new Error(`版本不一致：package.json=${pkg.version}，CHANGELOG.md 顶部=${top[1]}`);
  }
  return pkg.version;
}

/** 递增一个版本，并同步写入 package.json、VERSION、CHANGELOG.md。 */
export async function bumpVersion(kind = 'patch', { rootDir = PROJECT_ROOT, note, date = today() } = {}) {
  const current = await checkVersion(rootDir);
  const next = nextVersion(current, kind);
  const packagePath = resolve(rootDir, 'package.json');
  const versionPath = resolve(rootDir, 'VERSION');
  const changelogPath = resolve(rootDir, 'CHANGELOG.md');

  const pkgText = await readFile(packagePath, 'utf8');
  const updatedPkg = pkgText.replace(/^(\s*"version"\s*:\s*")[^"]+(")/m, `$1${next}$2`);
  if (updatedPkg === pkgText) throw new Error('未能在 package.json 中找到可替换的 version 字段');

  const changelog = await readFile(changelogPath, 'utf8');
  const rawNote = String(note ?? process.env.VERSION_NOTE ?? '常规更新').replace(/\r\n/g, '\n').trim();
  const notes = (rawNote || '常规更新').split('\n').map((line) => line.trim()).filter(Boolean)
    .map((line) => `- ${line.replace(/^[-*]\s+/, '')}`).join('\n');
  const section = `## [${next}] - ${date}\n\n### 更新\n\n${notes}\n`;
  const headingAt = changelog.search(/^## \[/m);
  const before = (headingAt === -1 ? changelog : changelog.slice(0, headingAt)).replace(/\s+$/, '');
  const after = headingAt === -1 ? '' : changelog.slice(headingAt);
  const updatedLog = `${before}\n\n${section}${after ? `\n${after}` : ''}`;

  await Promise.all([
    writeFile(packagePath, updatedPkg),
    writeFile(versionPath, `${next}\n`),
    writeFile(changelogPath, updatedLog),
  ]);
  return next;
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0] ?? 'show';
  if (command === 'show' || command === 'version') {
    console.log(await checkVersion());
    return;
  }
  if (command === 'check') {
    console.log(`版本一致：v${await checkVersion()}`);
    return;
  }
  let kind = command;
  if (command === 'bump') {
    kind = BUMP_KINDS.has(argv[1]) ? argv[1] : 'patch';
  }
  if (BUMP_KINDS.has(kind)) {
    const noteAt = argv.indexOf('--note');
    const note = noteAt >= 0 ? argv[noteAt + 1] : undefined;
    const before = await checkVersion();
    const after = await bumpVersion(kind, { note });
    console.log(`版本已递增：v${before} → v${after}（package.json / VERSION / CHANGELOG.md 已同步）`);
    return;
  }
  throw new Error('用法：node scripts/version.mjs [show|check|patch|minor|major|bump [patch|minor|major]] [--note "说明"]');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`版本操作失败：${error.message}`);
    process.exitCode = 1;
  });
}
