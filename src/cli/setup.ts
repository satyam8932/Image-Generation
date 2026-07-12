/**
 * `npm run setup` — a guided, one-time installer.
 *
 * It behaves like a friendly wizard: it creates every folder and starter file
 * the project needs, offers to set up the .env key, and never overwrites work
 * the client has already done (existing files are kept, not clobbered). At the
 * end it prints a short, numbered checklist of what to do next.
 */
import process from 'node:process';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import * as readline from 'node:readline/promises';
import chalk from 'chalk';
import { ensureDir, pathExists } from '../util/fs-safe.js';
import { CONFIG_JSON, PRODUCTS_CSV, ENV_EXAMPLE, PROMPTS } from '../setup/templates.js';
import { banner, line, success, info, warning } from './render.js';

const root = process.cwd();

async function main(): Promise<void> {
  banner('Setup', 'Creating the folders and starter files you need. Existing files are kept.');

  // 1. Folders -----------------------------------------------------------
  line('  ' + chalk.bold('Folders'));
  for (const dir of ['config', 'prompts', 'products', 'output', 'logs']) {
    await ensureDir(path.join(root, dir));
    success(`${dir}/`);
  }
  line();

  // 2. Starter files (never overwrite existing ones) ---------------------
  line('  ' + chalk.bold('Starter files'));
  await createIfMissing(path.join(root, 'config', 'config.json'), CONFIG_JSON);
  await createIfMissing(path.join(root, 'products.csv'), PRODUCTS_CSV);
  await createIfMissing(path.join(root, '.env.example'), ENV_EXAMPLE);
  await createIfMissing(path.join(root, 'products', '.gitkeep'), '');
  for (const [name, content] of Object.entries(PROMPTS)) {
    await createIfMissing(path.join(root, 'prompts', name), content);
  }
  line();

  // 3. The API key (.env) ------------------------------------------------
  line('  ' + chalk.bold('OpenAI API key'));
  await setUpEnv();
  line();

  // 4. Next steps --------------------------------------------------------
  line('  ' + chalk.bold.green('Setup complete! Next steps:'));
  line(`   ${chalk.cyan('1.')} Put your product photos in the ${chalk.bold('products')} folder.`);
  line(`   ${chalk.cyan('2.')} Open ${chalk.bold('products.csv')} and list one row per photo (see CSV_GUIDE.md).`);
  line(`   ${chalk.cyan('3.')} Make sure your key is in the ${chalk.bold('.env')} file.`);
  line(`   ${chalk.cyan('4.')} Run ${chalk.bold('npm run doctor')} to check everything is ready.`);
  line(`   ${chalk.cyan('5.')} Run ${chalk.bold('npm start')} and relax — images appear in the ${chalk.bold('output')} folder.`);
  line();
}

/** Writes a file only if it does not already exist. Reports what it did. */
async function createIfMissing(filePath: string, content: string): Promise<void> {
  const rel = path.relative(root, filePath);
  if (await pathExists(filePath)) {
    info(`${rel} ${chalk.dim('(already exists — kept your version)')}`);
    return;
  }
  await writeFile(filePath, content, 'utf8');
  success(rel);
}

/**
 * Ensures a .env exists. If interactive, offers to paste the key now; otherwise
 * creates a .env from the template for the client to edit.
 */
async function setUpEnv(): Promise<void> {
  const envPath = path.join(root, '.env');
  if (await pathExists(envPath)) {
    info('.env ' + chalk.dim('(already exists — kept your version)'));
    return;
  }

  // Non-interactive shells (no TTY): just lay down the template file.
  if (!process.stdin.isTTY) {
    await writeFile(envPath, ENV_EXAMPLE, 'utf8');
    success('.env created from template — open it and paste your key.');
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question('  Paste your OpenAI key now? Press Enter to skip. Key: ')).trim();
    if (answer === '') {
      await writeFile(envPath, ENV_EXAMPLE, 'utf8');
      success('.env created from template — open it later and paste your key.');
      return;
    }
    if (!answer.startsWith('sk-')) {
      await writeFile(envPath, ENV_EXAMPLE, 'utf8');
      warning('That did not look like a key (keys start with "sk-"). Created a blank .env to edit instead.');
      return;
    }
    await writeFile(envPath, `OPENAI_API_KEY=${answer}\n`, 'utf8');
    success('.env created with your key. It is private and ignored by git.');
  } finally {
    rl.close();
  }
}

main().catch((error: unknown) => {
  warning('Setup ran into a problem.');
  line('  ' + chalk.dim(error instanceof Error ? error.message : String(error)));
  process.exit(1);
});
