/**
 * `npm start` — the one command the client runs.
 *
 * The whole flow lives here at a high level so it reads like a checklist:
 * validate everything, then generate, then summarize. Every expected problem is
 * shown as a friendly message; nothing scary ever reaches the screen. The heavy
 * lifting is delegated to focused modules (config, csv, prepare-run, generator).
 */
import process from 'node:process';
import dotenv from 'dotenv';
import chalk from 'chalk';
import { loadConfig } from './config/loader.js';
import { loadProducts } from './core/csv.js';
import { prepareProducts } from './core/prepare-run.js';
import { requireApiKey } from './core/env.js';
import { productClass } from './core/categories.js';
import { PromptRepository } from './core/prompt-repository.js';
import { ProgressStore } from './core/progress-store.js';
import { OpenAIImageClient } from './core/image-client.js';
import { Generator } from './core/generator.js';
import { Logger } from './util/logger.js';
import { banner, line, info, warning, printError } from './cli/render.js';
import { printRunSummary, logRunSummary } from './cli/summary.js';

async function main(): Promise<void> {
  dotenv.config();
  banner('AI Product Image Studio', 'Generating your product images. You can leave this running.');

  // --- Validation phase (fails friendly, before any image is generated) ---
  const config = await loadConfig();
  const apiKey = requireApiKey();
  const products = await loadProducts(config.paths.csv);
  const prepared = await prepareProducts(config, products);

  // From here on we have a log file, so unexpected errors get recorded.
  const logger = new Logger(config.paths.logs);
  logger.section(`RUN STARTED — ${new Date().toLocaleString()}`);
  logger.info(
    `Model ${config.model}, size ${config.size}, quality ${config.quality}, ` +
      `${config.viewsByClass.clothing.length} clothing / ${config.viewsByClass.footwear.length} footwear view(s), ` +
      `concurrency ${config.concurrency}.`,
  );

  try {
    // --- Run plan (so the client knows what is about to happen) ---
    let totalImages = 0;
    for (const { product } of prepared.products) {
      const cls = productClass(product.category, config.footwear);
      totalImages += config.viewsByClass[cls].length;
    }
    line('  ' + chalk.bold('Run plan'));
    info(`Products         : ${prepared.products.length}`);
    info(`Clothing images  : ${config.viewsByClass.clothing.length} each (${config.viewsByClass.clothing.map((v) => v.label).join(', ') || 'none'})`);
    info(`Footwear images  : ${config.viewsByClass.footwear.length} each (${config.viewsByClass.footwear.map((v) => v.label).join(', ') || 'none'})`);
    info(`Total images     : ${totalImages}`);
    info(`At a time        : ${config.concurrency} product(s)`);
    info(`Model            : ${config.model} (${config.size}, ${config.quality} quality)`);
    info(
      `Credit safety    : ${config.safety.canary ? 'canary on' : 'canary off'}, ` +
        `stop after ${config.safety.maxConsecutiveFailures || '∞'} failures in a row`,
    );
    for (const w of prepared.warnings) warning(w);
    line();

    // --- Generation phase ---
    const generator = new Generator({
      config,
      client: new OpenAIImageClient(apiKey),
      prompts: new PromptRepository(config.paths.prompts),
      progress: await ProgressStore.open(config.paths.progressFile, (message) => {
        warning(message);
        logger.warn(message);
      }),
      logger,
    });

    const result = await generator.run(prepared.products);

    // --- Summary phase ---
    printRunSummary(result, config);
    logRunSummary(result, logger);
    info(`A full log was saved to: ${logger.file}`);
    await logger.close();

    // Exit code: 0 when nothing failed; 1 when some images need another run.
    process.exit(result.failed > 0 ? 1 : 0);
  } catch (unexpected) {
    // An error we did not anticipate. Record the full details to the log, show
    // a short, calm message on screen.
    logger.error('UNEXPECTED ERROR: ' + describe(unexpected));
    await logger.close();
    printError(unexpected, logger.file);
    process.exit(1);
  }
}

/** Full technical description for the log file only (includes stack). */
function describe(error: unknown): string {
  if (error instanceof Error) return `${error.message}\n${error.stack ?? ''}`;
  return String(error);
}

main().catch((error: unknown) => {
  // Validation-phase errors (before the logger exists) land here.
  printError(error);
  process.exit(1);
});
