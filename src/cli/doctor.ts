/**
 * `npm run doctor` — a friendly, read-only health check.
 *
 * It verifies everything the real run needs (Node, dependencies, API key,
 * config, folders, CSV, photos, prompts) and prints a clear pass/fail report.
 * It NEVER generates images and NEVER changes anything except creating the
 * output/logs folders if they are missing. Run it any time to answer the
 * question "is everything ready for tonight's run?".
 */
import process from 'node:process';
import path from 'node:path';
import dotenv from 'dotenv';
import chalk from 'chalk';
import { loadConfig, type ResolvedConfig } from '../config/loader.js';
import { loadProducts } from '../core/csv.js';
import { prepareProducts } from '../core/prepare-run.js';
import { readApiKey } from '../core/env.js';
import { ensureDir, pathExists } from '../util/fs-safe.js';
import { isFriendlyError } from '../core/errors.js';
import { banner, line, success, failure, warning, info } from './render.js';

dotenv.config();

/** Minimum Node.js major version we support. */
const MIN_NODE_MAJOR = 20;

async function main(): Promise<void> {
  banner('Doctor', 'Checking that everything is ready to generate images.');

  let allGood = true;
  const fail = (): void => {
    allGood = false;
  };

  // 1. Node version -------------------------------------------------------
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor >= MIN_NODE_MAJOR) {
    success(`Node.js ${process.versions.node} (need ${MIN_NODE_MAJOR} or newer).`);
  } else {
    failure(`Node.js ${process.versions.node} is too old. Please install version ${MIN_NODE_MAJOR} or newer.`);
    fail();
  }

  // 2. Dependencies installed --------------------------------------------
  const hasModules = await pathExists(path.resolve(process.cwd(), 'node_modules'));
  if (hasModules) {
    success('Dependencies are installed.');
  } else {
    failure('Dependencies are not installed. Run "npm install" first.');
    fail();
  }

  // 3. API key ------------------------------------------------------------
  const key = readApiKey();
  if (key.ok) {
    success(`OpenAI API key found (${key.masked}).`);
  } else {
    failure(key.reason ?? 'OpenAI API key is missing.');
    fail();
  }

  // 4. Config -------------------------------------------------------------
  let config: ResolvedConfig | undefined;
  try {
    config = await loadConfig();
    success(
      `Config loaded: model "${config.model}", ` +
        `${config.viewsByClass.clothing.length} image(s) per clothing item, ` +
        `${config.viewsByClass.footwear.length} per footwear item, ` +
        `${config.concurrency} product(s) at a time.`,
    );
  } catch (error) {
    failure(isFriendlyError(error) ? error.title : 'config.json could not be loaded.');
    if (isFriendlyError(error)) for (const d of error.details) line('    ' + chalk.dim(d));
    fail();
  }

  if (config) {
    // 5. Folders ----------------------------------------------------------
    for (const [label, dir] of [
      ['products', config.paths.products],
      ['prompts', config.paths.prompts],
    ] as const) {
      if (await pathExists(dir)) {
        success(`The ${label} folder exists.`);
      } else {
        failure(`The ${label} folder is missing: ${dir}`);
        fail();
      }
    }

    // Output/logs are created on demand; confirm we can write them.
    try {
      await ensureDir(config.paths.output);
      await ensureDir(config.paths.logs);
      success('The output and logs folders are ready to write.');
    } catch {
      failure('Could not create the output or logs folder. Check folder permissions.');
      fail();
    }

    // 6. CSV + 7. photos + prompts ---------------------------------------
    try {
      const products = await loadProducts(config.paths.csv);
      success(`CSV loaded: ${products.length} product row(s).`);

      try {
        const prepared = await prepareProducts(config, products);
        success(`Every product has a photo and a category prompt (${prepared.products.length} ready).`);
        for (const w of prepared.warnings) warning(w);
      } catch (error) {
        failure(isFriendlyError(error) ? error.title : 'Products could not be verified.');
        if (isFriendlyError(error)) for (const d of error.details) line('    ' + chalk.dim(d));
        fail();
      }
    } catch (error) {
      failure(isFriendlyError(error) ? error.title : 'The CSV could not be loaded.');
      if (isFriendlyError(error)) for (const d of error.details) line('    ' + chalk.dim(d));
      fail();
    }
  }

  // Summary ---------------------------------------------------------------
  line();
  if (allGood) {
    line(chalk.bgGreen.black.bold(' ALL GOOD ') + ' ' + chalk.green('You are ready. Run "npm start" to begin.'));
    line();
    process.exit(0);
  } else {
    line(chalk.bgRed.white.bold(' NEEDS ATTENTION ') + ' ' + chalk.red('Fix the items marked ✗ above, then run "npm run doctor" again.'));
    info('Most problems are solved in SETUP_GUIDE.md or TROUBLESHOOTING.md.');
    line();
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  // The doctor itself should never crash; if it does, show it kindly.
  failure('The doctor ran into an unexpected problem.');
  line('  ' + chalk.dim(error instanceof Error ? error.message : String(error)));
  process.exit(1);
});
