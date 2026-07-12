/**
 * The resume engine: tracks the status of every product and image in
 * progress.json so an interrupted run can pick up exactly where it left off.
 *
 * TWO SOURCES OF TRUTH, on purpose:
 *   1. The finished image FILE on disk is the ultimate proof that work is done.
 *      The orchestrator skips any image whose output file already exists. This
 *      means that even if progress.json is deleted or corrupted, we still never
 *      regenerate an image we already produced.
 *   2. progress.json records status, attempt counts, errors and timings. It is
 *      what powers "313 done, resume from 314", the summary, and the failure
 *      report — but it is an OPTIMISTIC LOG layered on top of the files, never
 *      the sole authority.
 *
 * Writes are atomic (temp file + rename) and single-flighted, so the file on
 * disk is always a complete, valid snapshot — never half-written.
 */
import { readFile } from 'node:fs/promises';
import { atomicWriteText } from '../util/fs-safe.js';
import type { ImageProgress, ProductProgress, ProgressFile, Status } from './types.js';

const CURRENT_VERSION = 1;

export class ProgressStore {
  private data: ProgressFile;
  private writing = false;
  private dirty = false;
  private waiters: Array<() => void> = [];

  private constructor(
    private readonly filePath: string,
    initial: ProgressFile,
  ) {
    this.data = initial;
  }

  /**
   * Loads progress.json, or starts a fresh record if it is missing/corrupt.
   * A corrupt file is backed up rather than silently overwritten.
   */
  static async open(
    filePath: string,
    onResetWarning?: (message: string) => void,
  ): Promise<ProgressStore> {
    const now = new Date().toISOString();
    const fresh: ProgressFile = { version: CURRENT_VERSION, startedAt: now, updatedAt: now, products: {} };

    let text: string | undefined;
    try {
      text = await readFile(filePath, 'utf8');
    } catch {
      return new ProgressStore(filePath, fresh);
    }

    try {
      const parsed = JSON.parse(text) as ProgressFile;
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.version === CURRENT_VERSION &&
        parsed.products &&
        typeof parsed.products === 'object'
      ) {
        // Keep the original start time so total elapsed time stays meaningful.
        return new ProgressStore(filePath, parsed);
      }
      throw new Error('Unrecognized progress file shape.');
    } catch {
      // Back the bad file up so nothing is lost, then start clean. Finished
      // images on disk are still detected and skipped, so no work is redone.
      const backup = `${filePath}.corrupt-${Date.now()}.bak`;
      await atomicWriteText(backup, text).catch(() => undefined);
      onResetWarning?.(
        `progress.json was unreadable and has been reset. A backup was saved to ${backup}. ` +
          'Already-generated images will still be detected and skipped.',
      );
      return new ProgressStore(filePath, fresh);
    }
  }

  /** Ensures a product and all its image slots exist (defaulting to pending). */
  ensureProduct(filename: string, viewIds: readonly string[]): void {
    let product = this.data.products[filename];
    if (!product) {
      product = { status: 'pending', images: {} };
      this.data.products[filename] = product;
    }
    for (const viewId of viewIds) {
      if (!product.images[viewId]) {
        product.images[viewId] = { status: 'pending', attempts: 0 };
      }
    }
  }

  /** Reads the stored record for one image, if present. */
  getImage(filename: string, viewId: string): ImageProgress | undefined {
    return this.data.products[filename]?.images[viewId];
  }

  /** Marks an image as running (and bumps its attempt counter). */
  markRunning(filename: string, viewId: string): void {
    const image = this.requireImage(filename, viewId);
    image.status = 'running';
    image.attempts += 1;
    image.updatedAt = new Date().toISOString();
    this.recomputeProduct(filename);
    this.scheduleSave();
  }

  /** Marks an image as completed with its output path and duration. */
  markCompleted(filename: string, viewId: string, outputPath: string, durationMs: number): void {
    const image = this.requireImage(filename, viewId);
    image.status = 'completed';
    image.outputPath = outputPath;
    image.durationMs = durationMs;
    delete image.error;
    image.updatedAt = new Date().toISOString();
    this.recomputeProduct(filename);
    this.scheduleSave();
  }

  /** Marks an image as skipped (its file already existed on disk). */
  markSkipped(filename: string, viewId: string, outputPath: string): void {
    const image = this.requireImage(filename, viewId);
    image.status = 'skipped';
    image.outputPath = outputPath;
    delete image.error;
    image.updatedAt = new Date().toISOString();
    this.recomputeProduct(filename);
    this.scheduleSave();
  }

  /**
   * Resets an image to pending. Used when a run is interrupted (Ctrl+C) while
   * the image was in flight, so the next run treats it as unfinished rather
   * than as a real failure.
   */
  markPending(filename: string, viewId: string): void {
    const image = this.requireImage(filename, viewId);
    image.status = 'pending';
    delete image.error;
    image.updatedAt = new Date().toISOString();
    this.recomputeProduct(filename);
    this.scheduleSave();
  }

  /** Marks an image as failed after all retries were exhausted. */
  markFailed(filename: string, viewId: string, error: string): void {
    const image = this.requireImage(filename, viewId);
    image.status = 'failed';
    image.error = error;
    image.updatedAt = new Date().toISOString();
    this.recomputeProduct(filename);
    this.scheduleSave();
  }

  /** A read-only snapshot for the summary/report. */
  snapshot(): ProgressFile {
    return this.data;
  }

  /** Waits until all pending writes have been flushed to disk. */
  async flush(): Promise<void> {
    this.dirty = true;
    await new Promise<void>((resolve) => {
      this.waiters.push(resolve);
      void this.drain();
    });
  }

  private requireImage(filename: string, viewId: string): ImageProgress {
    const image = this.data.products[filename]?.images[viewId];
    if (!image) {
      // Should never happen because ensureProduct runs first; fail loudly if it does.
      throw new Error(`Progress record missing for ${filename} / ${viewId}.`);
    }
    return image;
  }

  /** Rolls the individual image statuses up into an overall product status. */
  private recomputeProduct(filename: string): void {
    const product = this.data.products[filename];
    if (!product) return;
    product.status = rollUp(Object.values(product.images));
  }

  private scheduleSave(): void {
    this.dirty = true;
    void this.drain();
  }

  /** Single-flight writer: coalesces bursts of changes into sequential writes. */
  private async drain(): Promise<void> {
    if (this.writing) return;
    this.writing = true;
    try {
      while (this.dirty) {
        this.dirty = false;
        this.data.updatedAt = new Date().toISOString();
        await atomicWriteText(this.filePath, JSON.stringify(this.data, null, 2));
      }
    } finally {
      this.writing = false;
      const waiters = this.waiters;
      this.waiters = [];
      for (const resolve of waiters) resolve();
    }
  }
}

/** Combines a product's image statuses into one overall status. */
function rollUp(images: ProductProgress['images'][string][]): Status {
  if (images.length === 0) return 'pending';
  const statuses = images.map((i) => i.status);
  const done = (s: Status): boolean => s === 'completed' || s === 'skipped';

  if (statuses.every(done)) return 'completed';
  if (statuses.some((s) => s === 'running')) return 'running';
  if (statuses.some((s) => s === 'pending')) return 'pending';
  // No pending or running left, and not all done -> at least one failed.
  return 'failed';
}
