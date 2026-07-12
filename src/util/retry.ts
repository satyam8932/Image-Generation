/**
 * A generic retry engine with exponential backoff and jitter.
 *
 * This is the heart of "runs reliably overnight". A single flaky network call,
 * a rate limit, or a brief timeout must NOT end the run. We retry transient
 * failures with growing delays, but give up immediately on permanent ones
 * (a bad request will never succeed no matter how many times we try).
 *
 * Backoff formula: delay = min(maxDelay, initialDelay * factor^(attempt-1)),
 * then multiplied by a random jitter in [0.5, 1.0] so many workers do not all
 * retry at the exact same instant (which would cause a "thundering herd").
 */
import { GenerationError, type FailureKind } from '../core/errors.js';

export interface RetryOptions {
  readonly maxAttempts: number;
  readonly initialDelayMs: number;
  readonly maxDelayMs: number;
  readonly backoffFactor: number;
  /** Lets a graceful shutdown cancel a pending wait immediately. */
  readonly signal?: AbortSignal;
  /** Called before each wait, so callers can log/update the UI. */
  readonly onRetry?: (info: RetryInfo) => void;
}

export interface RetryInfo {
  /** The attempt that just failed (1-based). */
  readonly attempt: number;
  readonly maxAttempts: number;
  /** How long we will wait before the next attempt. */
  readonly delayMs: number;
  readonly reason: string;
}

/**
 * An error can hint how long to wait (e.g. a 429 with a Retry-After header).
 * If present, we never wait less than this.
 */
interface RetryHint {
  retryAfterMs?: number;
}

/** Classifies an error into retryable / permanent, defaulting to PERMANENT. */
function classify(error: unknown): FailureKind {
  if (error instanceof GenerationError) {
    return error.kind;
  }
  // Unknown errors default to permanent: we never retry something we do not
  // understand, because a retry could pay for the same image twice. Callers that
  // know a failure is safe to retry must say so explicitly via GenerationError.
  return 'permanent';
}

/** Extracts a human-readable reason from any thrown value. */
function reasonOf(error: unknown): string {
  if (error instanceof GenerationError) return error.reason;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Reads an optional retry-after hint (milliseconds) off an error object. */
function retryAfterOf(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'retryAfterMs' in error) {
    const value = (error as RetryHint).retryAfterMs;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return value;
    }
  }
  return undefined;
}

/** A sleep that resolves early (rejecting) if the abort signal fires. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new GenerationError('Cancelled by shutdown.', 'permanent'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new GenerationError('Cancelled by shutdown.', 'permanent'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Runs `fn`, retrying transient failures according to `options`.
 *
 * @param fn  Receives the 1-based attempt number. Throw to signal failure.
 * @returns   The successful result of `fn`.
 * @throws    The last error once all attempts are exhausted, or immediately for
 *            a permanent failure.
 */
export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  const { maxAttempts, initialDelayMs, maxDelayMs, backoffFactor, signal, onRetry } = options;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw new GenerationError('Cancelled by shutdown.', 'permanent');
    }
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;

      // Permanent failures never benefit from another try.
      if (classify(error) === 'permanent') {
        throw error;
      }
      // No attempts left.
      if (attempt >= maxAttempts) {
        break;
      }

      const backoff = Math.min(maxDelayMs, initialDelayMs * backoffFactor ** (attempt - 1));
      const jittered = Math.round(backoff * (0.5 + Math.random() * 0.5));
      const hinted = retryAfterOf(error);
      const delayMs = hinted !== undefined ? Math.max(jittered, hinted) : jittered;

      onRetry?.({ attempt, maxAttempts, delayMs, reason: reasonOf(error) });
      await sleep(delayMs, signal);
    }
  }

  throw lastError;
}
