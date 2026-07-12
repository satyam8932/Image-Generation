/**
 * Temporary end-to-end smoke test (not shipped).
 * Exercises config -> csv -> prepare -> generator with STUB image clients (no
 * OpenAI calls, no cost). Verifies the chained-pipeline behavior and the
 * credit-safety guardrails:
 *   - clothing gets flat + front + left + right; footwear gets flat + 2 angles
 *   - chaining: front is generated FROM the flat image, left/right FROM front
 *   - resume skips finished images
 *   - a failed anchor blocks its children WITHOUT any extra API calls
 *   - permanent errors are never retried; canary + circuit breaker halt the run
 */
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile, access } from 'node:fs/promises';

import { loadConfig, type ResolvedConfig } from '../src/config/loader.js';
import { loadProducts } from '../src/core/csv.js';
import { prepareProducts, type ResolvedProduct } from '../src/core/prepare-run.js';
import { PromptRepository } from '../src/core/prompt-repository.js';
import { ProgressStore } from '../src/core/progress-store.js';
import { Generator, type RunResult } from '../src/core/generator.js';
import { Logger } from '../src/util/logger.js';
import { GenerationError } from '../src/core/errors.js';
import type { ImageClient, ImageRequest, ImageResult } from '../src/core/image-client.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

let failures = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
}
async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Base stub that records the input image path and prompt of every call. */
abstract class RecordingStub implements ImageClient {
  public readonly inputs: string[] = [];
  public readonly prompts: string[] = [];
  public readonly refCounts: number[] = [];
  async generate(request: ImageRequest): Promise<ImageResult> {
    this.inputs.push(request.sourceImagePath);
    this.prompts.push(request.prompt);
    this.refCounts.push(request.additionalImages?.length ?? 0);
    return this.handle(request);
  }
  refCountForInputEndingWith(suffix: string): number {
    const i = this.inputs.findIndex((p) => p.endsWith(suffix));
    return i >= 0 ? (this.refCounts[i] ?? 0) : 0;
  }
  promptForInputEndingWith(suffix: string): string | undefined {
    const i = this.inputs.findIndex((p) => p.endsWith(suffix));
    return i >= 0 ? this.prompts[i] : undefined;
  }
  get calls(): number {
    return this.inputs.length;
  }
  countInputsEndingWith(suffix: string): number {
    return this.inputs.filter((p) => p.endsWith(suffix)).length;
  }
  protected abstract handle(request: ImageRequest): Promise<ImageResult>;
}

class AlwaysSucceedStub extends RecordingStub {
  protected async handle(): Promise<ImageResult> {
    return { bytes: PNG, format: 'png' };
  }
}
class RetryOnceStub extends RecordingStub {
  private failed = false;
  protected async handle(): Promise<ImageResult> {
    if (!this.failed) {
      this.failed = true;
      throw new GenerationError('Simulated rate limit.', 'retryable');
    }
    return { bytes: PNG, format: 'png' };
  }
}
class AlwaysFailStub extends RecordingStub {
  constructor(private readonly kind: 'permanent' | 'retryable') {
    super();
  }
  protected async handle(): Promise<ImageResult> {
    throw new GenerationError('Simulated hard failure.', this.kind);
  }
}
/** Fails only when the input path contains a marker (e.g. one product's photo). */
class MarkerFailStub extends RecordingStub {
  constructor(private readonly failIfIncludes: string) {
    super();
  }
  protected async handle(request: ImageRequest): Promise<ImageResult> {
    if (request.sourceImagePath.includes(this.failIfIncludes)) {
      throw new GenerationError('Simulated anchor failure.', 'permanent');
    }
    return { bytes: PNG, format: 'png' };
  }
}

interface ScaffoldOpts {
  clothing?: number;
  footwear?: number;
  concurrency?: number;
  canary?: boolean;
  maxConsecutiveFailures?: number;
  noFrontBackground?: boolean;
  clothingCategory?: string;
}

/** Creates a fresh temp project with the default (new) view pipeline. */
async function scaffold(
  opts: ScaffoldOpts = {},
): Promise<{ config: ResolvedConfig; products: readonly ResolvedProduct[] }> {
  const clothing = opts.clothing ?? 1;
  const footwear = opts.footwear ?? 1;
  const clothingCategory = opts.clothingCategory ?? 'dress';
  const root = await mkdtemp(path.join(os.tmpdir(), 'studio-smoke-'));
  await mkdir(path.join(root, 'config'));
  await mkdir(path.join(root, 'prompts'));
  await mkdir(path.join(root, 'products'));

  const view = (
    id: string,
    mode: string,
    basedOn: string | null,
    appliesTo: string[],
    background?: string,
  ): Record<string, unknown> => ({
    id,
    label: id,
    mode,
    basedOn,
    appliesTo,
    promptInstruction: id,
    enabled: true,
    ...(background !== undefined ? { background } : {}),
  });

  await writeFile(
    path.join(root, 'config', 'config.json'),
    JSON.stringify({
      openai: { model: 'gpt-image-1', size: '1024x1024', quality: 'high', inputFidelity: 'high', outputFormat: 'png', partialImages: 2 },
      generation: {
        images: [
          view('flat', 'variation', null, ['clothing', 'footwear'], 'a soft grey studio'),
          view('front', 'wear', 'flat', ['clothing'], opts.noFrontBackground ? undefined : 'a bright living room'),
          view('left', 'reangle', 'front', ['clothing']),
          view('right', 'reangle', 'front', ['clothing']),
          view('side', 'reangle', 'flat', ['footwear']),
          view('threequarter', 'reangle', 'flat', ['footwear']),
        ],
      },
      concurrency: opts.concurrency ?? 2,
      retries: { maxAttempts: 5, initialDelayMs: 100, maxDelayMs: 1000, backoffFactor: 2 },
      safety: { canary: opts.canary ?? true, maxConsecutiveFailures: opts.maxConsecutiveFailures ?? 3 },
      models: { defaultGender: 'female', female: 'a female model', male: 'a male model' },
      footwearCategories: ['shoe', 'sneaker', 'sandal'],
      timeoutMs: 120000,
      paths: { products: 'products', prompts: 'prompts', output: 'output', logs: 'logs', csv: 'products.csv' },
    }),
  );
  await writeFile(path.join(root, 'prompts', `${clothingCategory}.md`), '# Garment\nKeep the print. {{primary_color}}.');
  await writeFile(path.join(root, 'prompts', 'shoe.md'), '# Shoe\nKeep the sole.');

  const rows = ['filename,category,product_name,gender,primary_color'];
  for (let i = 1; i <= clothing; i++) {
    const name = `dress${String(i).padStart(3, '0')}.jpg`;
    await writeFile(path.join(root, 'products', name), PNG);
    rows.push(`${name},${clothingCategory},Item ${i},Women,Blue`);
  }
  for (let i = 1; i <= footwear; i++) {
    const name = `shoe${String(i).padStart(3, '0')}.jpg`;
    await writeFile(path.join(root, 'products', name), PNG);
    rows.push(`${name},shoe,Shoe ${i},Men,Black`);
  }
  await writeFile(path.join(root, 'products.csv'), rows.join('\n') + '\n');

  const config = await loadConfig(root);
  const products = await loadProducts(config.paths.csv);
  const prepared = await prepareProducts(config, products);
  return { config, products: prepared.products };
}

async function runOnce(
  config: ResolvedConfig,
  products: readonly ResolvedProduct[],
  client: ImageClient,
): Promise<RunResult> {
  const logger = new Logger(config.paths.logs);
  const gen = new Generator({
    config,
    client,
    prompts: new PromptRepository(config.paths.prompts),
    progress: await ProgressStore.open(config.paths.progressFile),
    logger,
  });
  const result = await gen.run(products);
  await logger.close();
  return result;
}

async function main(): Promise<void> {
  // === T1: chaining — 1 clothing (4 shots) + 1 footwear (3 shots) = 7 ===
  {
    const { config, products } = await scaffold({ canary: false });
    const stub = new AlwaysSucceedStub();
    const result = await runOnce(config, products, stub);
    check('T1 clothing=4, footwear=3 -> 7 completed', result.completed === 7);
    check('T1 total API calls = 7', stub.calls === 7);
    check('T1 two anchors made from the original photos (.jpg)', stub.countInputsEndingWith('.jpg') === 2);
    check('T1 three shots chained from a flat.png (dress front + 2 shoe angles)', stub.countInputsEndingWith('flat.png') === 3);
    check('T1 two shots chained from front.png (left + right)', stub.countInputsEndingWith('front.png') === 2);
    check('T1 dress front on model written', await exists(path.join(config.paths.output, 'dress001', 'front.png')));
    check('T1 dress left written', await exists(path.join(config.paths.output, 'dress001', 'left.png')));
    check('T1 shoe threequarter written', await exists(path.join(config.paths.output, 'shoe001', 'threequarter.png')));

    // Background wiring: variation + wear get their configured scene; reangle inherits.
    const flatPrompt = stub.promptForInputEndingWith('dress001.jpg') ?? '';
    const frontPrompt = stub.promptForInputEndingWith(path.join('dress001', 'flat.png')) ?? '';
    const anglePrompt = stub.promptForInputEndingWith(path.join('dress001', 'front.png')) ?? '';
    check('T1 flat shot uses its configured background', flatPrompt.includes('a soft grey studio'));
    check('T1 front shot uses its configured background', frontPrompt.includes('a bright living room'));
    check('T1 angle shot inherits the background (no new scene)', anglePrompt.includes('keep the EXACT same background'));
    check('T1 upper-body garment crops to the torso', frontPrompt.includes('UPPER body'));

    // === T2: resume — nothing regenerated ===
    const stub2 = new AlwaysSucceedStub();
    const result2 = await runOnce(config, products, stub2);
    check('T2 resume: 0 generated again', result2.completed === 0);
    check('T2 resume: 7 skipped', result2.skipped === 7);
    check('T2 resume: API never called', stub2.calls === 0);
  }

  // === T3: safe (rate-limit) failures still retry ===
  {
    const { config, products } = await scaffold({ canary: false });
    const stub = new RetryOnceStub();
    const result = await runOnce(config, products, stub);
    check('T3 all 7 completed despite one safe failure', result.completed === 7);
    check('T3 retried once (8 calls for 7 images)', stub.calls === 8);
  }

  // === T4: canary halts a broken run after ONE image ===
  {
    const { config, products } = await scaffold({ canary: true });
    const stub = new AlwaysFailStub('permanent');
    const result = await runOnce(config, products, stub);
    check('T4 halted for safety', result.wasHaltedForSafety === true);
    check('T4 only ONE image attempted (canary)', stub.calls === 1);
    check('T4 nothing completed', result.completed === 0);
  }

  // === T5: circuit breaker stops after N consecutive anchor failures ===
  {
    const { config, products } = await scaffold({ clothing: 4, footwear: 0, canary: false, concurrency: 1, maxConsecutiveFailures: 3 });
    const stub = new AlwaysFailStub('permanent');
    const result = await runOnce(config, products, stub);
    check('T5 halted for safety', result.wasHaltedForSafety === true);
    check('T5 stopped at 3 anchor attempts (not all 4)', stub.calls === 3);
  }

  // === T6: a failed anchor blocks its children with NO extra API calls ===
  {
    const { config, products } = await scaffold({ canary: false, maxConsecutiveFailures: 0 });
    const stub = new MarkerFailStub('dress001.jpg'); // fail only the dress anchor
    const result = await runOnce(config, products, stub);
    check('T6 dress anchor + 3 shoe shots called only (4 calls)', stub.calls === 4);
    check('T6 dress children were NOT sent to the API', stub.countInputsEndingWith('front.png') === 0);
    check('T6 shoe (3) completed', result.completed === 3);
    check('T6 dress anchor + 3 blocked children counted as failed (4)', result.failed === 4);
    check('T6 not halted (breaker disabled)', result.wasHaltedForSafety === false);
  }

  // === T7: the same view id may exist once per class (clothing vs footwear) ===
  {
    const root = await mkdtemp(path.join(os.tmpdir(), 'studio-smoke-'));
    await mkdir(path.join(root, 'config'));
    const twoFlats = [
      { id: 'flat', label: 'c', mode: 'variation', basedOn: null, appliesTo: ['clothing'], promptInstruction: 'x', enabled: true },
      { id: 'flat', label: 'f', mode: 'variation', basedOn: null, appliesTo: ['footwear'], promptInstruction: 'y', enabled: true },
    ];
    await writeFile(path.join(root, 'config', 'config.json'), JSON.stringify({ generation: { images: twoFlats } }));
    const cfg = await loadConfig(root);
    check('T7 same id allowed across classes', cfg.viewsByClass.clothing.length === 1 && cfg.viewsByClass.footwear.length === 1);

    // But a duplicate id WITHIN one class is still rejected.
    await writeFile(
      path.join(root, 'config', 'config.json'),
      JSON.stringify({ generation: { images: [twoFlats[0], { ...twoFlats[0], label: 'dup' }] } }),
    );
    let rejected = false;
    try {
      await loadConfig(root);
    } catch {
      rejected = true;
    }
    check('T7 duplicate id within a class is rejected', rejected);
  }

  // === T8: a model shot with no configured background matches the original scene ===
  {
    const { config, products } = await scaffold({ canary: false, footwear: 0, noFrontBackground: true });
    const stub = new AlwaysSucceedStub();
    await runOnce(config, products, stub);
    const frontKey = path.join('dress001', 'flat.png');
    check('T8 no-background model shot uses scene reference', (stub.promptForInputEndingWith(frontKey) ?? '').includes('SECOND reference image'));
    check('T8 original photo passed as an extra reference image', stub.refCountForInputEndingWith(frontKey) === 1);
  }

  // === T9: a lower-body garment (trousers) crops the on-model shot to waist-and-legs ===
  {
    const { config, products } = await scaffold({ canary: false, footwear: 0, clothingCategory: 'trousers' });
    const stub = new AlwaysSucceedStub();
    await runOnce(config, products, stub);
    const frontPrompt = stub.promptForInputEndingWith(path.join('dress001', 'flat.png')) ?? '';
    check('T9 lower-body front shot crops to the lower body', frontPrompt.includes('LOWER body'));
    check('T9 lower-body front shot is not framed on the torso', !frontPrompt.includes('UPPER body'));
  }

  console.log(failures === 0 ? '\nALL SMOKE TESTS PASSED' : `\n${failures} SMOKE TEST(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('SMOKE TEST CRASHED:', e);
  process.exit(1);
});
