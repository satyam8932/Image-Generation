/**
 * `npm run try` — generate exactly ONE image, then stop.
 *
 * This is the cheap, safe way to prove your setup works (API key, verification,
 * network, prompt) BEFORE starting a big overnight run. It makes at most one
 * billable request: it does not retry, does not loop, and stops the instant it
 * gets a result or an error. It generates the FIRST shot (the flat variation) of
 * your first product — think of it as a single test shot.
 */
import process from 'node:process';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import chalk from 'chalk';
import { loadConfig } from '../config/loader.js';
import { loadProducts } from '../core/csv.js';
import { prepareProducts } from '../core/prepare-run.js';
import { requireApiKey } from '../core/env.js';
import { PromptRepository } from '../core/prompt-repository.js';
import { OpenAIImageClient } from '../core/image-client.js';
import { buildPrompt } from '../core/prompt-builder.js';
import { garmentRegion, productClass, resolveGender } from '../core/categories.js';
import { productFolderName } from '../core/generator.js';
import { atomicWriteFile } from '../util/fs-safe.js';
import { banner, line, info, success, printError } from './render.js';
import { formatDuration } from '../ui/dashboard.js';

async function main(): Promise<void> {
  dotenv.config();
  banner('Test Shot', 'Generating ONE image to check your setup. This makes a single API call.');

  const config = await loadConfig();
  const apiKey = requireApiKey();
  const products = await loadProducts(config.paths.csv);
  const prepared = await prepareProducts(config, products);

  const first = prepared.products[0];
  if (!first) {
    line(chalk.yellow('Nothing to test: no products were found.'));
    process.exit(1);
    return;
  }

  const cls = productClass(first.product.category, config.footwear);
  const view = config.viewsByClass[cls][0];
  if (!view) {
    line(chalk.yellow(`Nothing to test: no image views are configured for ${cls} products.`));
    process.exit(1);
    return;
  }

  info(`Product : ${first.product.filename} (${first.product.category} → ${cls})`);
  info(`Shot    : ${view.label}`);
  info(`Model   : ${config.model} (${config.size}, ${config.quality} quality, ${view.inputFidelity} fidelity)`);
  line();
  line('  ' + chalk.dim('Generating… this usually takes 20–90 seconds. Please wait.'));

  const ext = config.outputFormat === 'jpeg' ? 'jpg' : config.outputFormat;
  const outputPath = path.join(config.paths.output, productFolderName(first.product.filename), `${view.id}.${ext}`);

  const client = new OpenAIImageClient(apiKey);
  const prompts = new PromptRepository(config.paths.prompts);
  const controller = new AbortController();
  const gender = resolveGender(first.product, config.models.defaultGender);

  const startedAt = Date.now();
  const [sourceBytes, categoryPrompt] = await Promise.all([
    readFile(first.sourceImagePath),
    prompts.load(first.product.category),
  ]);
  const prompt = buildPrompt({
    product: first.product,
    view,
    categoryPrompt,
    productClass: cls,
    gender,
    modelDescription: gender === 'male' ? config.models.male : config.models.female,
    isModelShot: cls === 'clothing' && view.mode !== 'variation',
    background: first.product.background.trim() || view.background[0] || '',
    garmentRegion: garmentRegion(first.product.category, config.lowerBody),
  });

  // Exactly one attempt — no retry loop, so this can never bill more than once.
  const result = await client.generate({
    model: config.model,
    prompt,
    sourceImagePath: first.sourceImagePath,
    sourceImageBytes: sourceBytes,
    size: config.size,
    quality: config.quality,
    inputFidelity: view.inputFidelity,
    outputFormat: config.outputFormat,
    partialImages: config.partialImages,
    timeoutMs: config.timeoutMs,
    signal: controller.signal,
  });

  await atomicWriteFile(outputPath, result.bytes);

  line();
  success(`It works! Test image saved in ${formatDuration(Date.now() - startedAt)}:`);
  line('  ' + chalk.bold(outputPath));
  line();
  line('  ' + chalk.cyan('Open that image and check it looks right, then run "npm start" for the full batch.'));
  line();
  process.exit(0);
}

main().catch((error: unknown) => {
  printError(error);
  line('  ' + chalk.dim('The test image did not generate. Fix the problem above, then run "npm run try" again.'));
  process.exit(1);
});
