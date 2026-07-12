/**
 * The live terminal dashboard the client watches (or glances at before bed).
 *
 * It renders a single, in-place updating panel — progress bar, counts, ETA,
 * speed, and the images currently being generated — using log-update so the
 * screen refreshes cleanly instead of scrolling endlessly.
 *
 * Design choices:
 *  - Because generation is concurrent, there is no single "current image"; we
 *    show ALL in-flight images (one line each) so the panel reflects reality.
 *  - ETA and speed are based on images actually FINISHED this session (not the
 *    ones skipped instantly from a previous run), so the estimate is honest.
 *  - If output is not a real terminal (e.g. piped to a file), we fall back to
 *    occasional plain status lines instead of animated redraws.
 */
import logUpdate from 'log-update';
import chalk from 'chalk';
import type { ImageTask } from '../core/types.js';

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const BAR_WIDTH = 34;

interface ActiveEntry {
  readonly label: string;
  attempt: number;
}

export class Dashboard {
  private readonly total: number;
  private readonly isTty: boolean;
  private readonly active = new Map<string, ActiveEntry>();

  private completed = 0;
  private failed = 0;
  private skipped = 0;
  private retries = 0;

  private sessionStart = 0;
  private finishedThisSession = 0;
  private frame = 0;
  private timer: NodeJS.Timeout | undefined;

  constructor(totalTasks: number, alreadyDone: number) {
    this.total = totalTasks;
    this.skipped = alreadyDone;
    this.isTty = Boolean(process.stdout.isTTY);
  }

  /** Begins the animation loop. */
  start(): void {
    this.sessionStart = Date.now();
    if (this.isTty) {
      this.timer = setInterval(() => this.render(), 200);
      this.timer.unref?.();
    }
  }

  /** An image has started generating. */
  onTaskStart(task: ImageTask, attempt: number): void {
    this.active.set(task.taskKey, {
      label: `${task.product.filename} ${chalk.dim('—')} ${task.view.label}`,
      attempt,
    });
  }

  /** A retry is about to happen for an in-flight image. */
  onTaskRetry(task: ImageTask, attempt: number): void {
    this.retries += 1;
    const entry = this.active.get(task.taskKey);
    if (entry) entry.attempt = attempt;
  }

  /** An image finished successfully (freshly generated). */
  onTaskCompleted(task: ImageTask): void {
    this.active.delete(task.taskKey);
    this.completed += 1;
    this.finishedThisSession += 1;
    this.tick(`${chalk.green('done')} ${task.product.filename} — ${task.view.label}`);
  }

  /** An image failed after all retries. */
  onTaskFailed(task: ImageTask, reason: string): void {
    this.active.delete(task.taskKey);
    this.failed += 1;
    this.finishedThisSession += 1;
    this.tick(`${chalk.red('fail')} ${task.product.filename} — ${task.view.label}: ${reason}`);
  }

  /** Stops the animation and clears the live panel. */
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    if (this.isTty) {
      this.render();
      logUpdate.done();
    }
  }

  /** In non-TTY mode, print a plain line per finished task. */
  private tick(plainLine: string): void {
    if (!this.isTty) {
      const done = this.doneCount();
      process.stdout.write(`[${done}/${this.total}] ${stripAnsi(plainLine)}\n`);
    }
  }

  private doneCount(): number {
    return this.completed + this.failed + this.skipped;
  }

  /** Renders the full panel (TTY only). */
  private render(): void {
    if (!this.isTty) return;
    this.frame = (this.frame + 1) % SPINNER.length;

    const done = this.doneCount();
    const remaining = Math.max(0, this.total - done);
    const ratio = this.total === 0 ? 1 : done / this.total;
    const filled = Math.round(ratio * BAR_WIDTH);
    const bar = chalk.green('█'.repeat(filled)) + chalk.gray('░'.repeat(BAR_WIDTH - filled));
    const percent = String(Math.round(ratio * 100)).padStart(3);

    const lines: string[] = [];
    lines.push('');
    lines.push('  ' + chalk.bold.cyan('AI Product Image Studio'));
    lines.push('');
    lines.push(`  ${bar} ${chalk.bold(`${percent}%`)}`);
    lines.push(
      `  ${chalk.bold(`${done} / ${this.total}`)} images  ` +
        chalk.dim('(') +
        chalk.green(`${this.completed} done`) +
        chalk.dim(', ') +
        chalk.cyan(`${this.skipped} already had`) +
        chalk.dim(', ') +
        (this.failed > 0 ? chalk.red(`${this.failed} failed`) : chalk.dim('0 failed')) +
        chalk.dim(')'),
    );

    const rate = this.ratePerHour();
    lines.push(
      `  ${chalk.dim('ETA')} ${chalk.bold(this.eta(remaining))}   ` +
        `${chalk.dim('Speed')} ${chalk.bold(rate > 0 ? `${rate}/hr` : '—')}   ` +
        `${chalk.dim('Retries')} ${chalk.bold(String(this.retries))}`,
    );

    lines.push('');
    if (this.active.size > 0) {
      lines.push('  ' + chalk.dim('Generating now:'));
      for (const entry of this.active.values()) {
        const attemptTag = entry.attempt > 1 ? chalk.yellow(` (retry ${entry.attempt - 1})`) : '';
        lines.push(`   ${chalk.cyan(SPINNER[this.frame])} ${entry.label}${attemptTag}`);
      }
    } else if (remaining > 0) {
      lines.push('  ' + chalk.dim('Starting…'));
    } else {
      lines.push('  ' + chalk.green('All finished.'));
    }
    lines.push('');

    logUpdate(lines.join('\n'));
  }

  /** Images finished this session per hour, for the speed/ETA readouts. */
  private ratePerHour(): number {
    const elapsedMs = Date.now() - this.sessionStart;
    if (this.finishedThisSession < 1 || elapsedMs < 1000) return 0;
    return Math.round((this.finishedThisSession / elapsedMs) * 3_600_000);
  }

  /** Formats a human ETA for the remaining images. */
  private eta(remaining: number): string {
    const elapsedMs = Date.now() - this.sessionStart;
    if (remaining === 0) return 'done';
    if (this.finishedThisSession < 1 || elapsedMs < 1000) return 'estimating…';
    const perMs = this.finishedThisSession / elapsedMs;
    const remainingMs = remaining / perMs;
    return formatDuration(remainingMs);
  }
}

/** Formats milliseconds as "1h 17m", "4m 20s", or "12s". */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Removes ANSI color codes for plain, non-TTY output. */
function stripAnsi(text: string): string {
  // Build the ESC (0x1b) matcher from a char code so no literal control byte
  // lives in the source file. Matches sequences like ESC[32m that chalk emits.
  const ansi = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
  return text.replace(ansi, '');
}
