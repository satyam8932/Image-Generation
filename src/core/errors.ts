/**
 * Friendly, user-facing errors.
 *
 * The whole app is used by a non-technical person. We never want them to see a
 * raw stack trace. Every error that is "expected" (a missing file, a bad config
 * value, a network hiccup) is expressed as a `FriendlyError`. The CLI catches
 * these and prints ONLY the friendly message — no scary internals.
 *
 * Anything that is NOT a FriendlyError is treated as a real bug: we still catch
 * it, but we show a short apology plus where the details were logged, instead of
 * dumping the stack to the screen.
 */

/**
 * An error we can safely show to the end user, in plain English.
 *
 * `title`  — one short line, e.g. "Missing prompt file".
 * `details`— optional extra lines explaining what to do about it.
 * `hint`   — optional final "how to fix" line.
 */
export class FriendlyError extends Error {
  public readonly title: string;
  public readonly details: string[];
  public readonly hint: string | undefined;

  constructor(title: string, options?: { details?: string[]; hint?: string; cause?: unknown }) {
    super(title);
    this.name = 'FriendlyError';
    this.title = title;
    this.details = options?.details ?? [];
    this.hint = options?.hint;
    if (options?.cause !== undefined) {
      // Preserve the original error for the log file (never shown on screen).
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

/** Type guard so callers can branch on friendly vs. unexpected errors. */
export function isFriendlyError(error: unknown): error is FriendlyError {
  return error instanceof FriendlyError;
}

/**
 * Classifies whether a failure is worth retrying.
 *
 * `retryable`  — transient: network blips, timeouts, rate limits, 5xx.
 * `permanent`  — will never succeed as-is: bad request, content policy, auth.
 */
export type FailureKind = 'retryable' | 'permanent';

/**
 * Wraps a failed image-generation attempt with a human-readable reason and a
 * classification the retry engine can act on.
 */
export class GenerationError extends Error {
  public readonly kind: FailureKind;
  public readonly reason: string;

  constructor(reason: string, kind: FailureKind, cause?: unknown) {
    super(reason);
    this.name = 'GenerationError';
    this.reason = reason;
    this.kind = kind;
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}
