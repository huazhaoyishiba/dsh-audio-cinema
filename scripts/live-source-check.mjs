#!/usr/bin/env node
/**
 * 可选的真实网络冒烟：导入音源 → 曲库搜索 → musicUrl 解析 → 票据音频代理。
 * 不属于离线单测；默认不内置任何音源，必须用 --source 指定一个或多个脚本地址/本地文件。
 */
import { readFile } from 'node:fs/promises';
import { basename, resolve as resolvePath } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCinema } from '../src/engine.mjs';
import { QUALITYS, STREAM_PREFIX } from '../src/protocol.mjs';

const USAGE = `用法：npm run test:live -- --source <URL|本地.js> [--source ...] [选项]

真实网络测试（按指定音源，不会写入插件正式存储）：
  1. 导入脚本并等待落雪 Worker 就绪
  2. 按各平台搜索关键词
  3. 解析播放地址、换取代理票据
  4. 通过插件流代理读取前 4 KB 并校验音频头

选项：
  --source <URL|文件>   必填，可重复；http(s) 地址或本地 .js 脚本
  --keyword <关键词>    搜索词（默认：晴天）
  --providers <列表>    只测这些平台，逗号分隔（默认：音源声明的全部平台）
  --tracks <数量>       每个平台最多尝试几首（1-5，默认：2）
  --quality <音质>      128k/320k/flac/flac24bit（默认：128k）
  --timeout <毫秒>      单次网络/解析等待上限（5000-120000，默认：30000）
  --json               输出机器可读 JSON
  --help, -h           显示本帮助

判定：至少有一首真实音频流通过代理返回可识别的音频字节才算通过，退出码 0；否则退出码 1。
示例：npm run test:live -- --source https://example.com/source.js --providers kw,tx --tracks 2
`;

function integerOption(name, raw, min, max) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} 必须是 ${min}-${max} 的整数`);
  return value;
}

export function parseLiveArgs(argv) {
  const options = {
    sources: [],
    keyword: '晴天',
    providers: [],
    tracks: 2,
    quality: '128k',
    timeoutMs: 30000,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { options.help = true; continue; }
    if (arg === '--json') { options.json = true; continue; }
    if (!arg.startsWith('-')) { options.sources.push(arg); continue; }
    const eq = arg.indexOf('=');
    const name = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : null;
    const value = () => {
      if (inline !== null) {
        if (!inline) throw new Error(`${name} 缺少取值`);
        return inline;
      }
      i += 1;
      if (i >= argv.length || argv[i].startsWith('--')) throw new Error(`${name} 缺少取值`);
      return argv[i];
    };
    switch (name) {
      case '--source': options.sources.push(value()); break;
      case '--keyword': options.keyword = value().trim(); if (!options.keyword) throw new Error('--keyword 不能为空'); break;
      case '--providers': options.providers = value().split(',').map((item) => item.trim().toLowerCase()).filter(Boolean); break;
      case '--tracks': options.tracks = integerOption('--tracks', value(), 1, 5); break;
      case '--quality': options.quality = value(); if (!QUALITYS.includes(options.quality)) throw new Error(`--quality 仅支持：${QUALITYS.join('/')}`); break;
      case '--timeout': options.timeoutMs = integerOption('--timeout', value(), 5000, 120000); break;
      default: throw new Error(`未知选项：${name}`);
    }
  }
  if (!options.help && options.sources.length === 0) throw new Error('至少需要一个 --source <URL|本地.js>');
  return options;
}

/** 根据文件头识别常见音频容器；无法识别时返回空串。 */
export function sniffAudio(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const ascii = (start, end) => Buffer.from(bytes.subarray(start, end)).toString('latin1');
  if (bytes.length >= 4 && ascii(0, 4) === 'fLaC') return 'flac';
  if (bytes.length >= 4 && ascii(0, 4) === 'OggS') return 'ogg';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav';
  if (bytes.length >= 3 && ascii(0, 3) === 'ID3') return 'mp3';
  if (bytes.length >= 8 && ascii(4, 8) === 'ftyp') return 'm4a';
  // MPEG 音频帧同步；避开 0xFF 后全 1 的填充/保留帧。
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0) return 'mp3';
  // ADTS AAC。
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return 'aac';
  return '';
}

async function readHead(body, limit = 4096) {
  if (body == null) return Buffer.alloc(0);
  if (typeof body === 'string') return Buffer.from(body).subarray(0, limit);
  if (body instanceof ArrayBuffer) return Buffer.from(body).subarray(0, limit);
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength).subarray(0, limit);
  if (typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (total < limit) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        chunks.push(chunk.subarray(0, limit - total));
        total += chunk.length;
        if (total >= limit) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return Buffer.concat(chunks, Math.min(total, limit));
  }
  if (typeof body[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let total = 0;
    for await (const part of body) {
      const chunk = Buffer.from(part);
      chunks.push(chunk.subarray(0, limit - total));
      total += chunk.length;
      if (total >= limit) break;
    }
    return Buffer.concat(chunks, Math.min(total, limit));
  }
  throw new Error('音频代理返回了无法读取的响应体');
}

function messageOf(error) {
  return error && typeof error.message === 'string' && error.message ? error.message : String(error || '未知错误');
}

function trackLabel(track) {
  const artist = track.artist ? ` - ${track.artist}` : '';
  return `${track.title}${artist}`;
}

function describeAttempt(attempt) {
  if (attempt.ok) {
    const type = attempt.contentType ? ` ${attempt.contentType}` : '';
    return `[OK] ${attempt.provider}《${attempt.track}》 ${attempt.format} HTTP ${attempt.httpStatus}${type} ${attempt.bytes}B ${attempt.elapsedMs}ms`;
  }
  const stage = attempt.stage === 'search' ? '搜索' : '解析';
  return `[FAIL] ${attempt.provider}${attempt.track ? `《${attempt.track}》` : ''} ${stage}失败：${attempt.error}`;
}

export async function runLiveSmoke(options, io = process.stdout) {
  const say = (line = '') => io.write(`${line}\n`);
  if (!options.json) {
    const scope = options.providers.length ? options.providers.join(',') : '音源声明的全部平台';
    say(`真实音源冒烟：关键词「${options.keyword}」｜音质 ${options.quality}｜平台 ${scope}｜每平台最多 ${options.tracks} 首`);
  }
  const report = {
    ok: false,
    keyword: options.keyword,
    quality: options.quality,
    tracksPerProvider: options.tracks,
    checkedAt: new Date().toISOString(),
    sources: [],
  };

  for (const spec of options.sources) {
    const startedAt = Date.now();
    const sourceReport = { input: spec, ok: false, label: /^https?:\/\//i.test(spec) ? spec : basename(spec), attempts: [] };
    report.sources.push(sourceReport);
    let engine;
    try {
      const input = /^https?:\/\//i.test(spec)
        ? { url: spec }
        : { text: await readFile(resolvePath(spec), 'utf8') };
      engine = createCinema({
        load: async () => ({ schemaVersion: 1, sources: [], activeSourceId: null, settings: { quality: options.quality, volume: 0.8, playMode: 'list' }, favorites: [], history: [] }),
        save: async () => {},
        timeoutMs: options.timeoutMs,
      });
      const snapshot = await engine.dispatch({ type: 'source.import', input });
      const source = snapshot.sources.find((item) => item.id === snapshot.activeSourceId) ?? snapshot.sources[snapshot.sources.length - 1];
      if (!source) throw new Error('导入后未找到音源');
      sourceReport.source = { id: source.id, name: source.name, kind: source.kind, qualitys: source.qualitys };
      let providers = source.providers.map((item) => item.id);
      if (options.providers.length) {
        const missing = options.providers.filter((id) => !providers.includes(id));
        if (missing.length) sourceReport.warning = `音源未声明平台：${missing.join(',')}`;
        providers = providers.filter((id) => options.providers.includes(id));
      }
      if (!providers.length) throw new Error(`音源没有可测试的平台${options.providers.length ? `（指定 ${options.providers.join(',')}）` : ''}`);
      if (!options.json) say(`\n[导入] ${source.name}${source.kind === 'lx' ? '（落雪脚本）' : ''}，平台：${providers.join(',')}`);

      for (const provider of providers) {
        let tracks = [];
        try {
          const result = await engine.search({ keyword: options.keyword, provider, page: 1, limit: options.tracks });
          tracks = result.tracks.slice(0, options.tracks);
          if (!tracks.length) {
            const attempt = { provider, stage: 'search', ok: false, error: '没有搜索到歌曲' };
            sourceReport.attempts.push(attempt);
            if (!options.json) say(`  ${describeAttempt(attempt)}`);
            continue;
          }
        } catch (error) {
          const attempt = { provider, stage: 'search', ok: false, error: messageOf(error) };
          sourceReport.attempts.push(attempt);
          if (!options.json) say(`  ${describeAttempt(attempt)}`);
          continue;
        }
        for (const track of tracks) {
          const started = Date.now();
          const attempt = { provider, stage: 'resolve', track: trackLabel(track), quality: options.quality, ok: false, elapsedMs: 0 };
          sourceReport.attempts.push(attempt);
          let controller;
          try {
            // 逐平台诊断时，不能把其他平台的换源成功记到当前平台。
            const resolved = await engine.resolveUrl({ track, quality: options.quality, refresh: true }, { allowToggleSource: false });
            if (!resolved?.proxied || typeof resolved.url !== 'string' || !resolved.url.startsWith(STREAM_PREFIX)) {
              throw new Error('引擎没有返回受保护的音频流地址');
            }
            attempt.quality = resolved.quality || options.quality;
            const ticket = resolved.url.slice(STREAM_PREFIX.length);
            if (!ticket) throw new Error('音频代理票据为空');
            controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), options.timeoutMs);
            let proxied;
            try {
              proxied = await engine.proxy(ticket, { range: 'bytes=0-4095', signal: controller.signal });
            } finally {
              clearTimeout(timer);
            }
            if (!proxied) throw new Error('音频代理请求已取消');
            attempt.httpStatus = proxied.status;
            const contentType = proxied.headers?.['Content-Type'] || proxied.headers?.['content-type'] || '';
            attempt.contentType = contentType.split(';')[0].trim();
            const bytes = await readHead(proxied.body, 4096);
            attempt.bytes = bytes.length;
            if (proxied.status !== 200 && proxied.status !== 206) {
              const hint = bytes.length > 0 && attempt.contentType.startsWith('text/') ? `：${bytes.toString('utf8', 0, Math.min(bytes.length, 160))}` : '';
              throw new Error(`音频代理返回 HTTP ${proxied.status}${hint}`);
            }
            if (bytes.length === 0) throw new Error('音频流为空');
            const format = sniffAudio(bytes);
            attempt.format = format || 'unknown';
            if (!format) throw new Error(`返回的不是可识别音频（Content-Type: ${attempt.contentType || '未知'}）`);
            attempt.ok = true;
          } catch (error) {
            attempt.error = controller?.signal.aborted ? `超过 ${options.timeoutMs}ms 未完成` : messageOf(error);
          } finally {
            attempt.elapsedMs = Date.now() - started;
          }
          if (!options.json) say(`  ${describeAttempt(attempt)}`);
        }
      }
      sourceReport.ok = sourceReport.attempts.some((item) => item.ok);
    } catch (error) {
      sourceReport.error = messageOf(error);
      if (!options.json) say(`\n[FAIL] ${sourceReport.label}：${sourceReport.error}`);
    } finally {
      engine?.dispose();
    }
    sourceReport.elapsedMs = Date.now() - startedAt;
    const passed = sourceReport.attempts.filter((item) => item.ok).length;
    sourceReport.passed = passed;
    sourceReport.failed = sourceReport.attempts.length - passed;
    report.ok = report.ok || sourceReport.ok;
    if (!options.json) say(`\n[结果] ${sourceReport.label}：${sourceReport.ok ? '可用' : '不可用'}（成功 ${passed} / 失败 ${sourceReport.failed}，${sourceReport.elapsedMs}ms）`);
  }

  if (!options.json) say(`\n${report.ok ? '通过：至少有一首音频经过搜索、解析与流代理并返回了可识别音频。' : '未通过：没有读取到任何有效音频流；请根据上面的平台/解析/HTTP 错误排查音源或网络。'}`);
  return report;
}

async function main() {
  let options;
  try {
    options = parseLiveArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`参数错误：${messageOf(error)}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return;
  }
  const report = await runLiveSmoke(options, process.stdout);
  if (options.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolvePath(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`真实音源冒烟异常退出：${messageOf(error)}\n`);
    process.exitCode = 1;
  });
}
