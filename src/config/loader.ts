/**
 * Loads and validates config.json, then resolves it into a ready-to-use form.
 *
 * "Resolved" means:
 *   - Every path is turned into an absolute path (Windows-safe via path.resolve).
 *   - The enabled views are extracted as a clean list, in file order.
 *   - Zod validation errors are rewritten as FriendlyErrors.
 *
 * The rest of the app depends on `ResolvedConfig`, never on raw JSON.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ZodError } from 'zod';
import { ConfigSchema, type AppConfig } from './schema.js';
import { FriendlyError } from '../core/errors.js';
import type { ProductClass, ViewSpec } from '../core/types.js';

/** Config with all paths made absolute and views pre-filtered. */
export interface ResolvedConfig {
  readonly raw: AppConfig;
  readonly model: string;
  readonly size: AppConfig['openai']['size'];
  readonly quality: AppConfig['openai']['quality'];
  readonly outputFormat: AppConfig['openai']['outputFormat'];
  readonly partialImages: number;
  readonly concurrency: number;
  readonly timeoutMs: number;
  readonly retries: AppConfig['retries'];
  readonly safety: AppConfig['safety'];
  readonly models: AppConfig['models'];
  /** Categories treated as footwear (product-only), lowercased. */
  readonly footwear: ReadonlySet<string>;
  /** Categories worn on the lower body (bottoms), lowercased. */
  readonly lowerBody: ReadonlySet<string>;
  /** All enabled views, as clean ViewSpec objects. */
  readonly views: readonly ViewSpec[];
  /** Enabled views for each product class, ordered so parents precede children. */
  readonly viewsByClass: Readonly<Record<ProductClass, readonly ViewSpec[]>>;
  readonly paths: {
    readonly root: string;
    readonly products: string;
    readonly prompts: string;
    readonly output: string;
    readonly logs: string;
    readonly csv: string;
    readonly configFile: string;
    readonly progressFile: string;
  };
}

/** Default location of config.json relative to the project root. */
export const CONFIG_RELATIVE_PATH = path.join('config', 'config.json');

/**
 * Reads and validates config.json.
 *
 * @param root  Project root directory (defaults to the current working dir).
 * @throws FriendlyError if the file is missing, not valid JSON, or fails schema.
 */
export async function loadConfig(root: string = process.cwd()): Promise<ResolvedConfig> {
  const configFile = path.resolve(root, CONFIG_RELATIVE_PATH);

  let text: string;
  try {
    text = await readFile(configFile, 'utf8');
  } catch {
    throw new FriendlyError('Configuration file not found.', {
      details: [`Expected it here: ${configFile}`],
      hint: 'Run "npm run setup" to create a starter config.json.',
    });
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    throw new FriendlyError('config.json is not valid JSON.', {
      details: [
        'A common cause is a missing comma, or a trailing comma after the last item.',
        `File: ${configFile}`,
      ],
      hint: 'Open the file and check for typos, or run "npm run setup" to regenerate it.',
      cause,
    });
  }

  let parsed: AppConfig;
  try {
    parsed = ConfigSchema.parse(json);
  } catch (cause) {
    throw toFriendlyConfigError(cause, configFile);
  }

  const enabledViews = parsed.generation.images.filter((v) => v.enabled);
  if (enabledViews.length === 0) {
    throw new FriendlyError('No image views are enabled in config.json.', {
      details: ['Every view under "generation.images" has "enabled": false.'],
      hint: 'Set "enabled": true on at least one view, then run again.',
    });
  }

  // Turn each enabled view into a clean ViewSpec, deriving the input fidelity:
  // an explicit per-view value wins; otherwise a "variation" shot uses the global
  // default too — we want HIGH fidelity so the new design keeps the SAME garment
  // type/shape as the photo (trousers stay trousers); only colour/print change,
  // driven by the prompt. Chained shots also use the global default to preserve
  // the design and the model.
  const globalFidelity = parsed.openai.inputFidelity;
  const views: ViewSpec[] = enabledViews.map((v) => ({
    id: v.id,
    label: v.label,
    mode: v.mode,
    basedOn: v.basedOn,
    appliesTo: v.appliesTo,
    promptInstruction: v.promptInstruction,
    background: normalizeBackground(v.background),
    inputFidelity: v.inputFidelity ?? globalFidelity,
  }));

  // Validate and order the views separately for each product class. This allows
  // the same id (e.g. "flat") to exist once per class with different settings.
  const viewsByClass: Record<ProductClass, ViewSpec[]> = {
    clothing: resolveClassViews(views, 'clothing'),
    footwear: resolveClassViews(views, 'footwear'),
  };

  return {
    raw: parsed,
    model: parsed.openai.model,
    size: parsed.openai.size,
    quality: parsed.openai.quality,
    outputFormat: parsed.openai.outputFormat,
    partialImages: parsed.openai.partialImages,
    concurrency: parsed.concurrency,
    timeoutMs: parsed.timeoutMs,
    retries: parsed.retries,
    safety: parsed.safety,
    models: parsed.models,
    footwear: new Set(parsed.footwearCategories.map((c) => c.trim().toLowerCase())),
    lowerBody: new Set(parsed.lowerBodyCategories.map((c) => c.trim().toLowerCase())),
    views,
    viewsByClass,
    paths: {
      root,
      products: path.resolve(root, parsed.paths.products),
      prompts: path.resolve(root, parsed.paths.prompts),
      output: path.resolve(root, parsed.paths.output),
      logs: path.resolve(root, parsed.paths.logs),
      csv: path.resolve(root, parsed.paths.csv),
      configFile,
      progressFile: path.resolve(root, 'progress.json'),
    },
  };
}

/** Turns a Zod validation failure into a readable, non-scary error. */
function toFriendlyConfigError(cause: unknown, configFile: string): FriendlyError {
  if (!(cause instanceof ZodError)) {
    return new FriendlyError('config.json could not be read.', {
      details: [`File: ${configFile}`],
      hint: 'Run "npm run setup" to regenerate a working config.',
      cause,
    });
  }

  const lines = cause.issues.map((issue) => {
    const where = issue.path.length > 0 ? issue.path.join(' > ') : '(top level)';
    return `  • ${where}: ${issue.message}`;
  });

  return new FriendlyError('config.json has one or more invalid settings.', {
    details: [...lines, `File: ${configFile}`],
    hint: 'Fix the settings listed above, or run "npm run setup" to regenerate the file.',
    cause,
  });
}

/** Normalizes a view's optional background (string | string[] | undefined) to a clean array. */
function normalizeBackground(background: string | string[] | undefined): string[] {
  if (background === undefined) return [];
  const list = Array.isArray(background) ? background : [background];
  return list.map((s) => s.trim()).filter((s) => s.length > 0);
}

/**
 * Validates and orders the enabled views for ONE product class.
 *
 * Validation is per class, which lets the same id (e.g. "flat") exist once for
 * clothing and once for footwear with different settings. Within a class, ids
 * must be unique, every `basedOn` must point to another view of the same class,
 * the chain must not loop, and views are returned ordered parents-before-children.
 */
function resolveClassViews(views: readonly ViewSpec[], cls: ProductClass): ViewSpec[] {
  const subset = views.filter((v) => v.appliesTo.includes(cls));

  // Unique ids within this class (the id becomes the output file name).
  const seen = new Set<string>();
  for (const view of subset) {
    const key = view.id.toLowerCase();
    if (seen.has(key)) {
      throw new FriendlyError(`Two ${cls} image views share the id "${view.id}".`, {
        details: ['Each view for a product type needs a unique "id" (it becomes the file name).'],
        hint: 'Give them different ids in config.json, for example "angle" and "angle2".',
      });
    }
    seen.add(key);
  }

  const byId = new Map(subset.map((v) => [v.id, v]));

  // Every basedOn must reference another view that also runs for this class.
  for (const view of subset) {
    if (view.basedOn !== null && !byId.has(view.basedOn)) {
      throw new FriendlyError(`Image view "${view.id}" is based on "${view.basedOn}".`, {
        details: [`But no ${cls} view has the id "${view.basedOn}".`],
        hint: `Point "basedOn" at a view that also runs for ${cls}, or set it to null.`,
      });
    }
  }

  // Loop detection via depth-first colouring (0 = unseen, 1 = on stack, 2 = done).
  const state = new Map<string, 0 | 1 | 2>();
  const guard = (id: string): void => {
    const s = state.get(id) ?? 0;
    if (s === 2) return;
    if (s === 1) {
      throw new FriendlyError('Your image views form a loop.', {
        details: [`The "basedOn" chain cycles back on itself around "${id}".`],
        hint: 'Make sure the shots chain in one direction (e.g. flat -> front -> left), with no loop.',
      });
    }
    state.set(id, 1);
    const view = byId.get(id);
    if (view && view.basedOn !== null) guard(view.basedOn);
    state.set(id, 2);
  };
  for (const view of subset) guard(view.id);

  // Topological order: every view comes after the view it is based on.
  const ordered: ViewSpec[] = [];
  const done = new Set<string>();
  const place = (view: ViewSpec): void => {
    if (done.has(view.id)) return;
    if (view.basedOn !== null) {
      const parent = byId.get(view.basedOn);
      if (parent) place(parent);
    }
    done.add(view.id);
    ordered.push(view);
  };
  for (const view of subset) place(view);
  return ordered;
}
