// Aborting a response does not imply the server rolled back a command. The
// durable command receipt must still be retried with the original request ID.
export async function fetchWithDeadline(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 30_000,
  transport: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const supplied =
    init?.signal ?? (typeof input === 'object' && 'signal' in input ? input.signal : null);
  const abort = () => controller.abort();
  if (supplied?.aborted) abort();
  else supplied?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    return await transport(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    supplied?.removeEventListener('abort', abort);
  }
}
