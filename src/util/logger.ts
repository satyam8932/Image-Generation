/**
 * A small, dependency-free logger that writes a readable daily log file.
 *
 * Two audiences, two channels:
 *   - The TERMINAL shows the live dashboard (see ui/dashboard.ts). It is pretty
 *     but ephemeral.
 *   - The LOG FILE (logs/YYYY-MM-DD.log) is the permanent audit trail. Every
 *     start, finish, retry, failure and timing goes here so the client (or we)
 *     can review exactly what happened overnight.
 *
 * Writes are appended and flushed line-by-line. We deliberately keep the format
 * plain text (not JSON) because a non-technical person may open it in Notepad.
 */
import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS';

/** Formats a Date as YYYY-MM-DD in local time (used for the file name). */
function dayStamp(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Formats a full local timestamp for each log line. */
function timeStamp(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${dayStamp(date)} ${h}:${m}:${s}`;
}

export class Logger {
  private readonly stream: WriteStream;
  private readonly filePath: string;

  constructor(logsDir: string, now: Date = new Date()) {
    mkdirSync(logsDir, { recursive: true });
    this.filePath = path.join(logsDir, `${dayStamp(now)}.log`);
    // append mode: multiple runs on the same day add to the same file.
    this.stream = createWriteStream(this.filePath, { flags: 'a' });
  }

  /** Absolute path of the file currently being written. */
  get file(): string {
    return this.filePath;
  }

  info(message: string): void {
    this.write('INFO', message);
  }

  warn(message: string): void {
    this.write('WARN', message);
  }

  error(message: string): void {
    this.write('ERROR', message);
  }

  success(message: string): void {
    this.write('SUCCESS', message);
  }

  /** Writes a visual separator plus a section title (used for run boundaries). */
  section(title: string): void {
    this.stream.write(`\n${'='.repeat(64)}\n${title}\n${'='.repeat(64)}\n`);
  }

  /** Writes several already-formatted lines verbatim (used for the summary). */
  raw(lines: string[]): void {
    this.stream.write(lines.join('\n') + '\n');
  }

  private write(level: LogLevel, message: string): void {
    this.stream.write(`[${timeStamp(new Date())}] ${level.padEnd(7)} ${message}\n`);
  }

  /** Flushes and closes the log file. Call once at the very end of the run. */
  async close(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.stream.end(resolve);
    });
  }
}
