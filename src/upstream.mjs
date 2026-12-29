// 出站 HTTP 请求封装：超时、大小上限、统一错误信息。

export class UpstreamError extends Error {
  constructor(message, { retryable = false, status = 0 } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.retryable = retryable;
    this.status = status;
  }
}

export async function readLimited(response, maxBytes) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new UpstreamError('响应体过大');
    return text;
  }
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new UpstreamError('响应体过大');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
}

/** 发起一次出站请求并返回文本；严格遵守调用方给出的超时。 */
export async function upstreamText(fetchImpl, url, { method = 'GET', headers = {}, body, timeoutMs = 15000, maxBytes = 2 * 1024 * 1024, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new UpstreamError('请求超时', { retryable: true })), timeoutMs);
  const onAbort = () => controller.abort(signal.reason);
  if (signal) {
    if (signal.aborted) { clearTimeout(timer); throw new UpstreamError('请求已取消'); }
    signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    let response;
    try {
      response = await fetchImpl(url, { method, headers, body, redirect: 'follow', signal: controller.signal });
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason instanceof UpstreamError ? controller.signal.reason : new UpstreamError('请求已取消');
      throw new UpstreamError(`无法连接上游服务：${error?.cause?.code ?? error?.message ?? '网络错误'}`, { retryable: true });
    }
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      throw new UpstreamError(`上游返回 HTTP ${response.status}`, { retryable: response.status === 429 || response.status >= 500, status: response.status });
    }
    return await readLimited(response, maxBytes);
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    throw new UpstreamError(`读取上游响应失败：${error?.message ?? '未知错误'}`, { retryable: true });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function upstreamJson(fetchImpl, url, options) {
  const text = await upstreamText(fetchImpl, url, options);
  try {
    return JSON.parse(text);
  } catch {
    throw new UpstreamError('上游返回的不是合法 JSON');
  }
}
