/**
 * Small, shared presentation helpers for the terminal.
 *
 * Everything the user sees on screen goes through here so the look stays
 * consistent across the start/setup/doctor commands, and so a non-technical
 * person only ever sees friendly messages — never a raw stack trace.
 */
import chalk from 'chalk';
import { isFriendlyError } from '../core/errors.js';

export const symbols = {
  ok: chalk.green('✓'),
  fail: chalk.red('✗'),
  warn: chalk.yellow('!'),
  info: chalk.cyan('•'),
  arrow: chalk.dim('→'),
} as const;

/** A titled banner used at the top of each command. */
export function banner(title: string, subtitle?: string): void {
  const line = chalk.dim('─'.repeat(Math.max(title.length + 4, 40)));
  process.stdout.write('\n' + line + '\n');
  process.stdout.write('  ' + chalk.bold.cyan(title) + '\n');
  if (subtitle) process.stdout.write('  ' + chalk.dim(subtitle) + '\n');
  process.stdout.write(line + '\n\n');
}

/** A plain, indented line. */
export function line(text = ''): void {
  process.stdout.write(text + '\n');
}

/** A green success line. */
export function success(text: string): void {
  line(`${symbols.ok} ${text}`);
}

/** A red failure line. */
export function failure(text: string): void {
  line(`${symbols.fail} ${chalk.red(text)}`);
}

/** A yellow warning line. */
export function warning(text: string): void {
  line(`${symbols.warn} ${chalk.yellow(text)}`);
}

/** An informational line. */
export function info(text: string): void {
  line(`${symbols.info} ${text}`);
}

/**
 * Prints any error the way the end user should see it.
 *
 * Friendly errors are shown as a tidy, titled block. Unexpected errors get a
 * short apology and a pointer to the log file — never a stack trace on screen.
 */
export function printError(error: unknown, logHint?: string): void {
  process.stdout.write('\n');
  if (isFriendlyError(error)) {
    line(chalk.bgRed.white.bold(' PROBLEM ') + ' ' + chalk.red.bold(error.title));
    if (error.details.length > 0) {
      process.stdout.write('\n');
      for (const detail of error.details) line('  ' + detail);
    }
    if (error.hint) {
      process.stdout.write('\n');
      line('  ' + chalk.cyan('What to do: ') + error.hint);
    }
  } else {
    const message = error instanceof Error ? error.message : String(error);
    line(chalk.bgRed.white.bold(' UNEXPECTED ERROR ') + ' ' + chalk.red(message));
    if (logHint) {
      process.stdout.write('\n');
      line('  ' + chalk.dim('Full technical details were written to: ' + logHint));
    }
    line('  ' + chalk.dim('If this keeps happening, send that log file to your developer.'));
  }
  process.stdout.write('\n');
}
