/**
 * Shared domain types for the whole application.
 *
 * These describe the "nouns" of the system: a Product (one photo + its CSV row),
 * a ViewSpec (one kind of shot, e.g. Flat Lay), an ImageTask (generate ONE image
 * for ONE product), and the persisted progress that makes the run resumable.
 */

/**
 * One row of the CSV, already validated and normalized.
 *
 * `filename` is the key that links the CSV row to a file in the products folder.
 * Every other field is optional text that gets folded into the prompt. We keep
 * them as plain strings (empty string = "not provided") so prompt-building stays
 * simple and never has to guard against `undefined`.
 */
export interface Product {
  readonly filename: string;
  readonly category: string;
  readonly productName: string;
  readonly gender: string;
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly material: string;
  readonly brand: string;
  readonly specialFeatures: string;
  readonly generationNotes: string;
  /** Optional per-product background/scene override from the CSV (wins over the view default). */
  readonly background: string;
  /** Any extra CSV columns the client added, preserved verbatim for the prompt. */
  readonly extraFields: Readonly<Record<string, string>>;
}

/** Which class of product a view applies to. */
export type ProductClass = 'clothing' | 'footwear';

/** How a view is generated — this drives which master prompt is used. */
export type ViewMode =
  /** Invent a NEW colour/design variation of the product (the anchor image). */
  | 'variation'
  /** Put the (already-varied) product onto a human model. */
  | 'wear'
  /** Re-photograph the SAME product/model from a different angle. */
  | 'reangle';

/**
 * A single kind of shot to produce, e.g. "Flat" or "Front (on model)".
 * Comes from config.json so the client can add/remove/retune shots.
 *
 * Views form a small dependency graph within a product: the anchor "variation"
 * view is generated from the original photo, and later views are chained from an
 * earlier view's OUTPUT (see `basedOn`) so the new design and the model stay
 * identical across the whole set.
 */
export interface ViewSpec {
  /** Safe id used as the output filename, e.g. "front" -> front.png */
  readonly id: string;
  /** Human label shown in the terminal and logs, e.g. "Front (on model)". */
  readonly label: string;
  /** How this image is produced. */
  readonly mode: ViewMode;
  /**
   * The input for this view: `null` = the original product photo; otherwise the
   * id of another view whose finished image feeds this one (chaining).
   */
  readonly basedOn: string | null;
  /** Which product class this view is generated for. */
  readonly appliesTo: readonly ProductClass[];
  /** Shot-framing instruction added to the prompt (angle, framing). */
  readonly promptInstruction: string;
  /**
   * Background/scene options for this shot. When more than one is given, one is
   * chosen per product (deterministically) so different products get variety.
   * Empty means "use a sensible default". Ignored for reangle shots, which keep
   * the background of the image they are chained from.
   */
  readonly background: readonly string[];
  /**
   * How faithfully to copy the input image. Chained views use 'high' to preserve
   * the design/model; the variation anchor uses 'low' so it can change freely.
   */
  readonly inputFidelity: 'high' | 'low';
}

/** The lifecycle status of a product or an individual image. */
export type Status = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

/**
 * The atomic unit of work: produce exactly ONE image (one view) for ONE product.
 * Everything the worker needs is captured here so it has no hidden dependencies.
 */
export interface ImageTask {
  readonly product: Product;
  readonly view: ViewSpec;
  /**
   * Absolute path to the INPUT image to edit. For the variation anchor this is
   * the original product photo; for chained views it is a prior view's finished
   * output image.
   */
  readonly inputImagePath: string;
  /** Absolute path where the finished image will be written. */
  readonly outputImagePath: string;
  /** Stable key used in progress.json, e.g. "shoe001.jpg::front". */
  readonly taskKey: string;
}

/** Persisted record for a single generated image, stored in progress.json. */
export interface ImageProgress {
  status: Status;
  /** Relative output path once completed. */
  outputPath?: string;
  /** How many times we have tried to generate this image. */
  attempts: number;
  /** Last error message, when status is "failed". */
  error?: string;
  /** Wall-clock time of the successful (or last) attempt, in milliseconds. */
  durationMs?: number;
  /** ISO timestamp of the last update to this record. */
  updatedAt?: string;
}

/** Persisted record for a whole product (its collection of images). */
export interface ProductProgress {
  status: Status;
  images: Record<string, ImageProgress>;
}

/** The full on-disk resume file. */
export interface ProgressFile {
  /** Schema version, so future upgrades can migrate old files safely. */
  version: number;
  startedAt: string;
  updatedAt: string;
  products: Record<string, ProductProgress>;
}
