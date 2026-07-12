/**
 * The only file that talks to OpenAI — rewritten to be reliable AND to protect
 * the client's money.
 *
 * WHY THIS FILE IS SHAPED THE WAY IT IS
 * -------------------------------------
 * gpt-image-1 image edits take 30-90+ seconds. A plain (non-streaming) request
 * holds one long HTTP connection open with no data flowing, which networks and
 * proxies love to drop ("Premature close"). When that happened, the image had
 * ALREADY been generated and billed on OpenAI's side — but the old code saw an
 * error and retried, generating (and paying for) the image again and again.
 *
 * The fix has two halves:
 *
 *   1. STREAMING. We ask for `stream: true` with `partial_images`, so OpenAI
 *      sends preview events while it works. Data keeps flowing, so the
 *      connection stays alive and the final image actually arrives.
 *
 *   2. BILLING-SAFE ERRORS. The moment we receive ANY image data, we know the
 *      generation started and will be billed. From that point on we mark the
 *      failure "permanent" so the retry engine will NEVER re-run it. We only
 *      allow a retry for failures we are confident were NOT billed: rate limits
 *      (the request was rejected) and true connect-phase failures (DNS/refused,
 *      before the request reached the model). Everything else fails safely
 *      instead of risking a second charge.
 *
 * Partial images are low-resolution previews of the SAME generation; they do not
 * add cost. Set `partialImages` to 0 in config to disable them (not recommended,
 * as they are what keep the connection alive).
 */
import { Buffer } from 'node:buffer';
import path from 'node:path';
import OpenAI, {
  toFile,
  APIError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIUserAbortError,
  RateLimitError,
} from 'openai';
import type { ImageEditParamsStreaming } from 'openai/resources/images';
import { GenerationError } from './errors.js';

/** The output image formats gpt-image-1 can return. */
export type OutputFormat = 'png' | 'jpeg' | 'webp';

/** A minimal, injectable interface so callers do not depend on OpenAI directly. */
export interface ImageClient {
  generate(request: ImageRequest): Promise<ImageResult>;
}

export interface ImageRequest {
  readonly model: string;
  readonly prompt: string;
  readonly sourceImagePath: string;
  readonly sourceImageBytes: Buffer;
  /** Extra reference images (e.g. the original photo, for environment matching). */
  readonly additionalImages?: readonly { readonly bytes: Buffer; readonly path: string }[];
  readonly size: 'auto' | '1024x1024' | '1536x1024' | '1024x1536';
  readonly quality: 'auto' | 'low' | 'medium' | 'high';
  /** 'high' preserves fine product detail (recommended); costs slightly more. */
  readonly inputFidelity: 'high' | 'low';
  readonly outputFormat: OutputFormat;
  /** Number of preview events during generation (keeps the connection alive). */
  readonly partialImages: number;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
}

export interface ImageResult {
  readonly bytes: Buffer;
  readonly format: OutputFormat;
}

/** Connect-phase error codes that prove the request never reached the model. */
const SAFE_TO_RETRY_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED']);

/** Maps a file extension to the MIME type gpt-image-1 expects for the input. */
function mimeTypeFor(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    default:
      return 'image/png';
  }
}

export class OpenAIImageClient implements ImageClient {
  private readonly client: OpenAI;

  constructor(apiKey: string) {
    // maxRetries: 0 — we run our own billing-safe retry logic instead.
    this.client = new OpenAI({ apiKey, maxRetries: 0 });
  }

  async generate(request: ImageRequest): Promise<ImageResult> {
    // Becomes true as soon as any image data is received. If the request then
    // fails, we treat it as billed and refuse to retry.
    let generationStarted = false;

    try {
      const primary = await toFile(request.sourceImageBytes, path.basename(request.sourceImagePath), {
        type: mimeTypeFor(request.sourceImagePath),
      });
      const extras = await Promise.all(
        (request.additionalImages ?? []).map((ref) =>
          toFile(ref.bytes, path.basename(ref.path), { type: mimeTypeFor(ref.path) }),
        ),
      );
      const image = extras.length > 0 ? [primary, ...extras] : primary;

      // Typed explicitly as the streaming params so overload resolution picks
      // the streaming edit() (which returns an async-iterable Stream).
      const body: ImageEditParamsStreaming = {
        model: request.model,
        image,
        prompt: request.prompt,
        size: request.size,
        quality: request.quality,
        ...(request.model !== 'gpt-image-2' ? { input_fidelity: request.inputFidelity } : {}),
        output_format: request.outputFormat,
        n: 1,
        stream: true,
        partial_images: request.partialImages,
      } as ImageEditParamsStreaming;

      const stream = await this.client.images.edit(body, {
        timeout: request.timeoutMs,
        signal: request.signal,
        maxRetries: 0,
      });

      for await (const event of stream) {
        if (event.type === 'image_edit.partial_image') {
          generationStarted = true;
        } else if (event.type === 'image_edit.completed') {
          const bytes = Buffer.from(event.b64_json, 'base64');
          if (bytes.length === 0) {
            throw new GenerationError('OpenAI returned an empty image.', 'permanent');
          }
          return { bytes, format: event.output_format };
        }
      }

      // The stream ended without a "completed" event. If we saw a preview, the
      // image was billed, so do not retry; otherwise it is safe to retry.
      throw new GenerationError(
        'The image stream ended before the finished image arrived.',
        generationStarted ? 'permanent' : 'retryable',
      );
    } catch (error) {
      throw translateOpenAIError(error, generationStarted);
    }
  }
}

/**
 * Turns any thrown OpenAI/network error into a classified GenerationError.
 *
 * The guiding rule: only return 'retryable' when we are confident NO image was
 * generated (and therefore nothing was billed). When in doubt, return
 * 'permanent' so the run does not risk paying twice for the same image.
 */
function translateOpenAIError(error: unknown, generationStarted: boolean): GenerationError {
  // Already classified by us (e.g. empty image, stream ended).
  if (error instanceof GenerationError) return error;

  // A cancelled request (Ctrl+C shutdown) is not a real failure.
  if (error instanceof APIUserAbortError || (error instanceof Error && error.name === 'AbortError')) {
    return new GenerationError('Cancelled by shutdown.', 'permanent', error);
  }

  // If generation had already started, the image is (or will be) billed. Never
  // retry — that is exactly what drained credits before.
  if (generationStarted) {
    return new GenerationError(
      `Connection dropped after the image started generating — not retrying to avoid paying twice (${describe(error)}).`,
      'permanent',
      error,
    );
  }

  // Rate limited: the request was rejected before any work, so retrying is safe.
  if (error instanceof RateLimitError) {
    const err = new GenerationError('Rate limited by OpenAI.', 'retryable', error);
    const wait = retryAfterMs(error);
    if (wait !== undefined) (err as { retryAfterMs?: number }).retryAfterMs = wait;
    return err;
  }

  // Connection problems. Only retry the ones that prove we never reached the
  // server (DNS failure, connection refused). A mid-stream drop or timeout is
  // ambiguous — it may already be billed — so we do NOT retry it.
  if (error instanceof APIConnectionTimeoutError) {
    return new GenerationError(
      'Timed out waiting for OpenAI (no image received); not retrying automatically to protect your credits.',
      'permanent',
      error,
    );
  }
  if (error instanceof APIConnectionError) {
    const code = readErrorCode(error);
    if (code && SAFE_TO_RETRY_CODES.has(code)) {
      return new GenerationError(`Could not reach OpenAI (${code}); the request was not sent.`, 'retryable', error);
    }
    return new GenerationError(
      `Connection to OpenAI was interrupted (${describe(error)}); not retrying automatically to protect your credits.`,
      'permanent',
      error,
    );
  }

  // HTTP errors from OpenAI.
  if (error instanceof APIError) {
    const status = error.status ?? 0;
    const detail = shortMessage(error);
    if (status === 401) {
      return new GenerationError(
        'OpenAI rejected the API key (401). Check OPENAI_API_KEY in your .env file.',
        'permanent',
        error,
      );
    }
    if (status === 403) {
      return new GenerationError(
        `OpenAI denied access (403). ${detail}. If this mentions verification, your organization must be ` +
          'verified to use gpt-image-1 at platform.openai.com/settings.',
        'permanent',
        error,
      );
    }
    // 4xx (bad request / content policy) and 5xx (server error) are both
    // treated as permanent: a 5xx may still have generated and billed an image,
    // so we never auto-retry it.
    return new GenerationError(`OpenAI request failed (${status}): ${detail}.`, 'permanent', error);
  }

  // Anything unexpected: do NOT retry. This is the class of error that
  // previously drained credits by retrying blindly.
  return new GenerationError(
    `Unexpected error (not retrying to protect your credits): ${describe(error)}`,
    'permanent',
    error,
  );
}

/** Walks the error's `cause` chain looking for a Node error code (e.g. ECONNREFUSED). */
function readErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** A compact, safe one-line description of any thrown value. */
function describe(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.length > 200 ? `${raw.slice(0, 197)}...` : raw;
}

/** Extracts a compact message from an OpenAI APIError. */
function shortMessage(error: APIError): string {
  return describe(error.message ?? 'no details');
}

/** Reads a Retry-After header (seconds, or *-ms) and returns milliseconds. */
function retryAfterMs(error: APIError): number | undefined {
  const headers = error.headers;
  if (!headers || typeof headers.get !== 'function') return undefined;

  const ms = headers.get('retry-after-ms');
  if (ms && Number.isFinite(Number(ms))) return Number(ms);

  const seconds = headers.get('retry-after');
  if (seconds && Number.isFinite(Number(seconds))) return Number(seconds) * 1000;

  return undefined;
}
