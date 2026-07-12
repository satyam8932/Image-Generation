/**
 * Loads and sanity-checks the OpenAI API key from the environment (.env).
 *
 * We keep the two shapes the rest of the app needs:
 *   - readApiKey(): a non-throwing check used by the doctor to report status.
 *   - requireApiKey(): throws a FriendlyError, used on the real run path.
 *
 * We never print the key. When we need to show it, we mask all but the last 4.
 */
import { FriendlyError } from './errors.js';

export interface ApiKeyStatus {
  readonly ok: boolean;
  readonly masked?: string;
  readonly reason?: string;
}

/** Masks a key for display: sk-....abcd. */
export function maskKey(key: string): string {
  const tail = key.slice(-4);
  return `sk-...${tail}`;
}

/** Non-throwing check of OPENAI_API_KEY. Used by the doctor. */
export function readApiKey(): ApiKeyStatus {
  const raw = process.env['OPENAI_API_KEY']?.trim();

  if (!raw) {
    return { ok: false, reason: 'OPENAI_API_KEY is not set. Create a .env file with your key.' };
  }
  if (raw === 'sk-paste-your-key-here') {
    return { ok: false, reason: 'The .env file still has the placeholder key. Paste your real key.' };
  }
  if (!raw.startsWith('sk-')) {
    return { ok: false, reason: 'OPENAI_API_KEY does not look like a real key (it should start with "sk-").' };
  }
  if (raw.length < 20) {
    return { ok: false, reason: 'OPENAI_API_KEY looks too short to be a real key.' };
  }
  return { ok: true, masked: maskKey(raw) };
}

/** Throwing version used on the run path. Returns the raw key when valid. */
export function requireApiKey(): string {
  const status = readApiKey();
  if (!status.ok) {
    throw new FriendlyError('OpenAI API key problem.', {
      details: [status.reason ?? 'The API key is missing or invalid.'],
      hint: 'Open the .env file and set OPENAI_API_KEY=sk-your-real-key, then run again.',
    });
  }
  // Safe: readApiKey only returns ok when the env var is a non-empty string.
  return process.env['OPENAI_API_KEY']!.trim();
}
