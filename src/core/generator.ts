/**
 * The orchestrator: turns validated products into finished images, reliably.
 *
 * Each product is a small PIPELINE of chained shots (see prompt-builder.ts):
 *   1. the anchor "variation" shot is generated from the original photo;
 *   2. later shots are generated from an EARLIER shot's finished image, so the
 *      new design (and, for clothing, the model) stays identical across the set.
 *
 * Because of that chaining, work is scheduled PER PRODUCT: up to `concurrency`
 * products run at once, and within a product the shots run in dependency order.
 * Resume is automatic — any shot whose output already exists on disk is reused
 * (and fed to the shots that depend on it) instead of being regenerated.
 *
 * The credit-safety guardrails are unchanged: a canary first image, a circuit
 * breaker on repeated failures, billing-safe retries, and immediate atomic
 * writes so a billed image is never lost.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pLimit from 'p-limit';
import type { ResolvedConfig } from '../config/loader.js';
import type { ImageClient } from './image-client.js';
import type { PromptRepository } from './prompt-repository.js';
import type { ProgressStore } from './progress-store.js';
import type { Logger } from '../util/logger.js';
import type { ResolvedProduct } from './prepare-run.js';
import type { ImageTask, ProductClass, ViewSpec } from './types.js';
import { GenerationError } from './errors.js';
import { buildPrompt } from './prompt-builder.js';
import { garmentRegion, productClass, resolveGender, type GarmentRegion, type ModelGender } from './categories.js';
import { withRetry } from '../util/retry.js';
import { atomicWriteFile, fileSize } from '../util/fs-safe.js';
import { Dashboard, formatDuration } from '../ui/dashboard.js';

/** A single image that failed permanently, for the end-of-run report. */
export interface FailureRecord {
  readonly filename: string;
  readonly view: string;
  readonly reason: string;
}

/** The outcome of a full run, used for the summary and exit code. */
export interface RunResult {
  readonly totalTasks: number;
  readonly completed: number;
  readonly failed: number;
  readonly skipped: number;
  readonly interrupted: number;
  readonly durationMs: number;
  readonly failures: readonly FailureRecord[];
  readonly wasInterrupted: boolean;
  readonly wasHaltedForSafety: boolean;
  readonly haltReason?: string;
}

export interface GeneratorDeps {
  readonly config: ResolvedConfig;
  readonly client: ImageClient;
  readonly prompts: PromptRepository;
  readonly progress: ProgressStore;
  readonly logger: Logger;
}

/** Everything needed to generate one product's set of images. */
interface ProductPlan {
  readonly product: ResolvedProduct['product'];
  readonly sourceImagePath: string;
  readonly productClass: ProductClass;
  /** Views for this product's class, ordered so parents precede children. */
  readonly views: readonly ViewSpec[];
  readonly viewById: Map<string, ViewSpec>;
  readonly folder: string;
  readonly gender: ModelGender;
  readonly modelDescription: string;
  /** Upper- vs lower-body garment — controls how tightly on-model shots crop. */
  readonly garmentRegion: GarmentRegion;
}

export class Generator {
  private readonly config: ResolvedConfig;
  private readonly client: ImageClient;
  private readonly prompts: PromptRepository;
  private readonly progress: ProgressStore;
  private readonly logger: Logger;
  private readonly outputExt: string;

  // Shutdown coordination.
  private readonly abort = new AbortController();
  private shuttingDown = false;
  private stopSignalCount = 0;

  // Safety guardrails (protect the client's OpenAI credits).
  private haltForSafety = false;
  private haltReason: string | undefined;
  private consecutiveFailures = 0;

  // Session counters.
  private totalTasks = 0;
  private completed = 0;
  private failed = 0;
  private readonly failures: FailureRecord[] = [];

  constructor(deps: GeneratorDeps) {
    this.config = deps.config;
    this.client = deps.client;
    this.prompts = deps.prompts;
    this.progress = deps.progress;
    this.logger = deps.logger;
    this.outputExt = deps.config.outputFormat === 'jpeg' ? 'jpg' : deps.config.outputFormat;
  }

  /** Runs generation for the given, already-validated products. */
  async run(products: readonly ResolvedProduct[]): Promise<RunResult> {
    const startedAt = Date.now();
    const plans = this.buildPlans(products);

    // A product whose class has no configured views cannot be generated.
    const orphanClasses = [...new Set(plans.filter((p) => p.views.length === 0).map((p) => p.productClass))];
    if (orphanClasses.length > 0) {
      throw new GenerationError(
        `No image views are configured for these product types: ${orphanClasses.join(', ')}. ` +
          'Add at least one view with that type in its "appliesTo" (see CONFIG_GUIDE.md).',
        'permanent',
      );
    }

    // Register progress entries and count the total + already-finished shots.
    let alreadyDone = 0;
    for (const plan of plans) {
      this.progress.ensureProduct(plan.product.filename, plan.views.map((v) => v.id));
      for (const view of plan.views) {
        this.totalTasks += 1;
        if ((await fileSize(this.outputPathFor(plan, view))) > 0) alreadyDone += 1;
      }
    }

    this.logger.info(
      `Plan: ${plans.length} product(s), ${this.totalTasks} image(s) total — ` +
        `${alreadyDone} already done, ${this.totalTasks - alreadyDone} to generate.`,
    );

    const dashboard = new Dashboard(this.totalTasks, alreadyDone);
    const removeSignals = this.installSignalHandlers(dashboard);
    dashboard.start();

    // CANARY: generate just the first product's first (anchor) shot, alone, to
    // prove the setup works before firing everything.
    const firstPlan = plans[0];
    const firstView = firstPlan?.views[0];
    const remainingToGenerate = this.totalTasks - alreadyDone;
    if (this.config.safety.canary && firstPlan && firstView && remainingToGenerate > 1) {
      this.logger.info('Canary: generating the first image alone to verify everything works.');
      await this.processView(firstPlan, firstView, dashboard);
      if (this.failed > 0) {
        this.triggerHalt(
          'The first test image failed, so the run was stopped before generating more ' +
            '(this protects your OpenAI credits). See the failure above and the log for the reason.',
        );
      }
    }

    // Main pool: work on several products at once; each product runs in order.
    if (!this.haltForSafety && !this.shuttingDown) {
      const limit = pLimit(this.config.concurrency);
      await Promise.all(plans.map((plan) => limit(() => this.runProduct(plan, dashboard))));
    }

    dashboard.stop();
    removeSignals();
    await this.progress.flush();

    const interrupted = Math.max(0, this.totalTasks - alreadyDone - this.completed - this.failed);
    return {
      totalTasks: this.totalTasks,
      completed: this.completed,
      failed: this.failed,
      skipped: alreadyDone,
      interrupted,
      durationMs: Date.now() - startedAt,
      failures: this.failures,
      wasInterrupted: this.shuttingDown,
      wasHaltedForSafety: this.haltForSafety,
      ...(this.haltReason !== undefined ? { haltReason: this.haltReason } : {}),
    };
  }

  /** Builds a generation plan (class, ordered views, model) for each product. */
  private buildPlans(products: readonly ResolvedProduct[]): ProductPlan[] {
    return products.map(({ product, sourceImagePath }) => {
      const cls = productClass(product.category, this.config.footwear);
      const views = this.config.viewsByClass[cls];
      const gender = resolveGender(product, this.config.models.defaultGender);
      return {
        product,
        sourceImagePath,
        productClass: cls,
        views,
        viewById: new Map(views.map((v) => [v.id, v])),
        folder: productFolderName(product.filename),
        gender,
        modelDescription: gender === 'male' ? this.config.models.male : this.config.models.female,
        garmentRegion: garmentRegion(product.category, this.config.lowerBody),
      };
    });
  }

  /** Runs all of one product's shots in dependency order. */
  private async runProduct(plan: ProductPlan, dashboard: Dashboard): Promise<void> {
    for (const view of plan.views) {
      if (this.shuttingDown || this.haltForSafety) return;
      await this.processView(plan, view, dashboard);
    }
  }

  /**
   * Handles a single shot: reuse it if already on disk, resolve its input image
   * (original photo or a chained shot), then generate it.
   */
  private async processView(plan: ProductPlan, view: ViewSpec, dashboard: Dashboard): Promise<void> {
    if (this.shuttingDown || this.haltForSafety) return;

    const filename = plan.product.filename;
    const outputPath = this.outputPathFor(plan, view);
    const relOut = path.relative(this.config.paths.root, outputPath);

    // Resume: an existing image is done; reuse it (it also feeds chained shots).
    if ((await fileSize(outputPath)) > 0) {
      this.progress.markSkipped(filename, view.id, relOut);
      return;
    }

    // Resolve the input image for this shot.
    let inputPath: string;
    if (view.basedOn === null) {
      inputPath = plan.sourceImagePath;
    } else {
      const parent = plan.viewById.get(view.basedOn);
      inputPath = parent ? this.outputPathFor(plan, parent) : '';
      if (!inputPath || (await fileSize(inputPath)) <= 0) {
        // The shot this one chains from was not produced (it failed). We cannot
        // generate this one without that input — and importantly, we make NO API
        // call, so this costs nothing.
        const reason = `not generated because the "${view.basedOn}" image it builds on is missing`;
        this.progress.markFailed(filename, view.id, reason);
        this.failed += 1;
        this.failures.push({ filename, view: view.label, reason });
        dashboard.onTaskFailed(this.makeTask(plan, view, inputPath || plan.sourceImagePath), reason);
        this.logger.warn(`SKIP   ${filename} — ${view.label}: ${reason}`);
        return;
      }
    }

    await this.generateView(plan, view, inputPath, dashboard);
  }

  /** Generates one shot from a resolved input image, with billing-safe retries. */
  private async generateView(
    plan: ProductPlan,
    view: ViewSpec,
    inputPath: string,
    dashboard: Dashboard,
  ): Promise<void> {
    const filename = plan.product.filename;
    const task = this.makeTask(plan, view, inputPath);
    const startedAt = Date.now();
    const isModelShot = plan.productClass === 'clothing' && view.mode !== 'variation';

    try {
      const [inputBytes, categoryPrompt] = await Promise.all([
        readFile(inputPath),
        this.prompts.load(plan.product.category),
      ]);
      // Background precedence: CSV override, then the view's configured list.
      // If an on-model shot still has none, match the ORIGINAL photo's environment
      // by passing it as a second reference image.
      const background = resolveBackground(plan.product, view);
      const useSceneReference = view.mode === 'wear' && background === '';
      const additionalImages = useSceneReference
        ? [{ bytes: await readFile(plan.sourceImagePath), path: plan.sourceImagePath }]
        : undefined;

      const prompt = buildPrompt({
        product: plan.product,
        view,
        categoryPrompt,
        productClass: plan.productClass,
        gender: plan.gender,
        modelDescription: plan.modelDescription,
        isModelShot,
        background,
        garmentRegion: plan.garmentRegion,
      });

      this.progress.markRunning(filename, view.id);
      dashboard.onTaskStart(task, 1);
      this.logger.info(`Start  ${filename} — ${view.label}`);

      const result = await withRetry(() => this.client.generate({
        model: this.config.model,
        prompt,
        sourceImagePath: inputPath,
        sourceImageBytes: inputBytes,
        ...(additionalImages ? { additionalImages } : {}),
        size: this.config.size,
        quality: this.config.quality,
        inputFidelity: view.inputFidelity,
        outputFormat: this.config.outputFormat,
        partialImages: this.config.partialImages,
        timeoutMs: this.config.timeoutMs,
        signal: this.abort.signal,
      }), {
        maxAttempts: this.config.retries.maxAttempts,
        initialDelayMs: this.config.retries.initialDelayMs,
        maxDelayMs: this.config.retries.maxDelayMs,
        backoffFactor: this.config.retries.backoffFactor,
        signal: this.abort.signal,
        onRetry: (info) => {
          dashboard.onTaskRetry(task, info.attempt + 1);
          this.logger.warn(
            `Retry  ${filename} — ${view.label}: ${info.reason} ` +
              `(attempt ${info.attempt}/${info.maxAttempts}, waiting ${formatDuration(info.delayMs)})`,
          );
        },
      });

      // Write the billed image to disk IMMEDIATELY, then record progress, so a
      // crash can never lose (or re-pay for) it.
      await atomicWriteFile(task.outputImagePath, result.bytes);

      const durationMs = Date.now() - startedAt;
      const relPath = path.relative(this.config.paths.root, task.outputImagePath);
      this.progress.markCompleted(filename, view.id, relPath, durationMs);
      this.completed += 1;
      this.consecutiveFailures = 0;
      dashboard.onTaskCompleted(task);
      this.logger.success(`Done   ${filename} — ${view.label} in ${formatDuration(durationMs)} -> ${relPath}`);
    } catch (error) {
      if (this.abort.signal.aborted || isCancellation(error)) {
        this.progress.markPending(filename, view.id);
        return;
      }

      const reason = error instanceof GenerationError ? error.reason : errorMessage(error);
      this.progress.markFailed(filename, view.id, reason);
      this.failed += 1;
      this.consecutiveFailures += 1;
      this.failures.push({ filename, view: view.label, reason });
      dashboard.onTaskFailed(task, reason);
      this.logger.error(`FAILED ${filename} — ${view.label}: ${reason}`);

      const max = this.config.safety.maxConsecutiveFailures;
      if (max > 0 && this.consecutiveFailures >= max) {
        this.triggerHalt(
          `${this.consecutiveFailures} images failed in a row, so the run was stopped to protect your ` +
            'OpenAI credits. Check your internet, API key and account balance, then run again to resume.',
        );
      }
    }
  }

  /** Absolute output path for one product + view. */
  private outputPathFor(plan: ProductPlan, view: ViewSpec): string {
    return path.join(this.config.paths.output, plan.folder, `${view.id}.${this.outputExt}`);
  }

  /** Builds an ImageTask (for the dashboard/logging). */
  private makeTask(plan: ProductPlan, view: ViewSpec, inputPath: string): ImageTask {
    return {
      product: plan.product,
      view,
      inputImagePath: inputPath,
      outputImagePath: this.outputPathFor(plan, view),
      taskKey: `${plan.product.filename}::${view.id}`,
    };
  }

  /** Stops the run to protect credits: no new shots start, in-flight are cancelled. */
  private triggerHalt(reason: string): void {
    if (this.haltForSafety) return;
    this.haltForSafety = true;
    this.haltReason = reason;
    this.abort.abort();
    this.logger.error(`SAFETY STOP: ${reason}`);
  }

  /**
   * Installs Ctrl+C / termination handling.
   * First signal: stop starting new shots, let in-flight ones finish.
   * Second signal: cancel in-flight shots too and wind down immediately.
   */
  private installSignalHandlers(dashboard: Dashboard): () => void {
    const handler = (): void => {
      this.stopSignalCount += 1;
      if (this.stopSignalCount === 1) {
        this.shuttingDown = true;
        dashboard.stop();
        this.logger.warn('Stop requested (Ctrl+C). Finishing in-progress images, then stopping.');
        process.stdout.write(
          '\n\nStopping after the current images finish… your progress is saved. ' +
            'Press Ctrl+C again to stop immediately.\n',
        );
        dashboard.start();
      } else {
        this.abort.abort();
        this.logger.warn('Second stop request. Cancelling in-progress images now.');
        process.stdout.write('\nStopping now. Run "npm start" again to resume where you left off.\n');
      }
    };

    process.on('SIGINT', handler);
    process.on('SIGTERM', handler);
    return () => {
      process.off('SIGINT', handler);
      process.off('SIGTERM', handler);
    };
  }
}

/**
 * Chooses the background/scene for one shot:
 *   1. a per-product CSV "background" value wins;
 *   2. otherwise pick from the view's background options — deterministically by
 *      product name, so different products get variety but the SAME product
 *      always gets the same background (stable across resume);
 *   3. otherwise empty (the prompt builder supplies a sensible default).
 */
function resolveBackground(product: ResolvedProduct['product'], view: ViewSpec): string {
  const override = product.background.trim();
  if (override) return override;
  const options = view.background;
  if (options.length === 0) return '';
  if (options.length === 1) return options[0] ?? '';
  return options[stableHash(product.filename) % options.length] ?? '';
}

/** A tiny stable string hash (djb2), so background choice is reproducible. */
function stableHash(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return hash;
}

/** True if an error is our internal "cancelled by shutdown" marker. */
function isCancellation(error: unknown): boolean {
  return error instanceof GenerationError && error.reason === 'Cancelled by shutdown.';
}

/** Best-effort readable message from any thrown value. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Turns a product filename into a safe output folder name.
 * "Nike Air Max.JPG" -> "nike-air-max". Keeps runs on Windows/macOS consistent.
 */
export function productFolderName(filename: string): string {
  const base = filename.slice(0, filename.length - path.extname(filename).length);
  const safe = base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return safe.length > 0 ? safe : 'product';
}
