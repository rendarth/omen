export class HttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export async function assertOk(response: Response): Promise<void> {
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) {
        detail = body.detail;
      }
    } catch {
      // ignore JSON parse failure on error responses
    }
    throw new HttpError(detail, response.status);
  }
}

export async function handleResponse<T>(response: Response): Promise<T> {
  await assertOk(response);
  if (response.status === 204) {
    return undefined as unknown as T;
  }
  return (await response.json()) as T;
}

export async function readSseEvents<T>(
  body: ReadableStream<Uint8Array>,
  onEvent: (payload: T) => void
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processBlock = (block: string) => {
    const line = block
      .split("\n")
      .find((entry) => entry.startsWith("data: "));
    if (!line) return;
    const payload = JSON.parse(line.slice(6)) as T;
    onEvent(payload);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      processBlock(part);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    processBlock(buffer);
  }
}
