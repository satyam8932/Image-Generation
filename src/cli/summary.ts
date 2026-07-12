/**
 * Renders the end-of-run summary — both to the screen and to the log file.
 *
 * This is the first thing the client sees when they wake up, so it answers the
 * only questions that matter at a glance: did it finish, how many succeeded, did
 * anything fail, and where are the images. Failures are framed calmly, because
 * the fix is always the same and always safe: run "npm start" again to resume.
 */
import chalk from 'chalk';
import type { ResolvedConfig } from '../config/loader.js';
import type { RunResult } from '../core/generator.js';
import type { Logger } from '../util/logger.js';
import { formatDuration } from '../ui/dashboard.js';
import { line } from './render.js';

/** Prints the summary panel to the terminal. */
export function printRunSummary(result: RunResult, config: ResolvedConfig): void {
  const speed = imagesPerHour(result);
  line();

  if (result.wasHaltedForSafety) {
    line(chalk.bgRed.white.bold(' STOPPED TO PROTECT YOUR CREDITS '));
    line();
    line('  ' + chalk.yellow(result.haltReason ?? 'The run stopped itself after repeated failures.'));
  } else if (result.wasInterrupted) {
    line(chalk.bgYellow.black.bold(' STOPPED ') + ' ' + chalk.yellow('You stopped the run. Progress is saved.'));
  } else if (result.failed === 0) {
    line(chalk.bgGreen.black.bold(' ALL DONE ') + ' ' + chalk.green('Every image was generated.'));
  } else {
    line(
      chalk.bgYellow.black.bold(' FINISHED WITH SOME FAILURES ') +
        ' ' +
        chalk.yellow(`${result.failed} image(s) did not generate.`),
    );
  }

  line();
  line('  ' + chalk.bold('Results'));
  line(`  ${chalk.green('Generated this run')} : ${result.completed}`);
  line(`  ${chalk.cyan('Already had')}        : ${result.skipped}`);
  line(`  ${chalk.red('Failed')}             : ${result.failed}`);
  if (result.interrupted > 0) line(`  ${chalk.yellow('Not started (stopped)')}: ${result.interrupted}`);
  line(`  ${chalk.dim('Total images')}       : ${result.totalTasks}`);
  line();
  line(`  ${chalk.dim('Time')}   : ${formatDuration(result.durationMs)}`);
  line(`  ${chalk.dim('Speed')}  : ${speed > 0 ? `${speed} images/hour` : '—'}`);
  line(`  ${chalk.dim('Images')} : ${config.paths.output}`);

  if (result.failures.length > 0) {
    line();
    line('  ' + chalk.bold.red('These images failed:'));
    for (const failure of result.failures.slice(0, 15)) {
      line(`   ${chalk.red('•')} ${failure.filename} — ${failure.view}: ${chalk.dim(failure.reason)}`);
    }
    if (result.failures.length > 15) {
      line(`   ${chalk.dim(`…and ${result.failures.length - 15} more (see the log file).`)}`);
    }
    line();
    line('  ' + chalk.cyan('To retry the failed images, just run "npm start" again — ') );
    line('  ' + chalk.cyan('it resumes and only regenerates what is missing.'));
  }
  line();
}

/** Writes the same summary, plainly, into the daily log file. */
export function logRunSummary(result: RunResult, logger: Logger): void {
  const speed = imagesPerHour(result);
  const outcome = result.wasHaltedForSafety
    ? 'STOPPED to protect credits'
    : result.wasInterrupted
      ? 'stopped by user'
      : result.failed === 0
        ? 'all done'
        : 'finished with failures';
  logger.section('RUN SUMMARY');
  logger.raw([
    `Outcome           : ${outcome}`,
    `Generated this run : ${result.completed}`,
    `Already had        : ${result.skipped}`,
    `Failed             : ${result.failed}`,
    `Not started        : ${result.interrupted}`,
    `Total images       : ${result.totalTasks}`,
    `Duration           : ${formatDuration(result.durationMs)}`,
    `Speed              : ${speed > 0 ? `${speed} images/hour` : 'n/a'}`,
  ]);
  if (result.failures.length > 0) {
    logger.raw(['', 'Failed images:']);
    logger.raw(result.failures.map((f) => `  - ${f.filename} / ${f.view}: ${f.reason}`));
  }
}

/** Images actually generated this run, per hour. */
function imagesPerHour(result: RunResult): number {
  if (result.completed < 1 || result.durationMs < 1000) return 0;
  return Math.round((result.completed / result.durationMs) * 3_600_000);
}
