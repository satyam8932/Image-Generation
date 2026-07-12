/**
 * The shape of config.json, described once with Zod.
 *
 * Zod gives us three things at once:
 *   1. A single source of truth for what a valid config looks like.
 *   2. Automatic defaults, so a short config still works.
 *   3. Precise, field-by-field error messages we can rewrite into plain English.
 *
 * Everything the client can tune lives here. Changing behavior never requires
 * touching code — only config.json.
 */
import { z } from 'zod';

/** Image sizes supported by gpt-image-1. "auto" lets the model pick. */
const ImageSize = z.enum(['auto', '1024x1024', '1536x1024', '1024x1536']);

/** Quality tiers supported by gpt-image-1. Higher = slower and more expensive. */
const ImageQuality = z.enum(['auto', 'low', 'medium', 'high']);

/** Which class of product a view is generated for. */
const ProductClassEnum = z.enum(['clothing', 'footwear']);

/** How a view is produced (chooses the master prompt). */
const ViewModeEnum = z.enum(['variation', 'wear', 'reangle']);

/** One kind of shot to generate. See PROMPT_GUIDE.md for how these chain together. */
const ViewConfig = z.object({
  /**
   * Short id, used as the output filename (front -> front.png).
   * Must be filename-safe: letters, numbers, dash, underscore.
   */
  id: z
    .string()
    .min(1, 'A view "id" cannot be empty.')
    .regex(/^[a-z0-9_-]+$/i, 'A view "id" may only contain letters, numbers, "-" and "_".'),
  /** Friendly label shown in the terminal and logs. */
  label: z.string().min(1, 'A view "label" cannot be empty.'),
  /**
   * How the image is made:
   *  - "variation": invent a new colour/design from the original photo (anchor).
   *  - "wear": place the product on a human model.
   *  - "reangle": re-photograph the same product/model from another angle.
   */
  mode: ViewModeEnum,
  /**
   * Where this view's INPUT comes from: null = the original product photo;
   * otherwise the id of another view whose finished image feeds this one.
   */
  basedOn: z.string().min(1).nullable().default(null),
  /** Which product classes this view runs for. */
  appliesTo: z.array(ProductClassEnum).min(1).default(['clothing', 'footwear']),
  /** The shot-framing sentence added to the prompt for this view. */
  promptInstruction: z.string().min(1, 'A view "promptInstruction" cannot be empty.'),
  /**
   * Background/scene for this shot: a single description, or a list to pick from
   * (one is chosen per product, giving variety across products). Omit to use a
   * sensible default. Ignored for "reangle" shots (they keep the chained image's
   * background). A per-product CSV "background" value overrides this.
   */
  background: z.union([z.string(), z.array(z.string().min(1))]).optional(),
  /**
   * Optional override of how faithfully to copy the input image. If omitted,
   * "variation" views use 'low' (free to change) and all others use 'high'
   * (preserve the design and model).
   */
  inputFidelity: z.enum(['high', 'low']).optional(),
  /** Turn a shot on or off without deleting it. */
  enabled: z.boolean().default(true),
});

/** Descriptions of the models used for on-model (clothing) shots. */
const ModelsConfig = z.object({
  /** Gender to use when a product's CSV row and category do not imply one. */
  defaultGender: z.enum(['male', 'female']).default('female'),
  /** Description of the female model (kept identical across a product's shots). */
  female: z
    .string()
    .min(1)
    .default(
      'a female fashion model in her mid-20s, medium slim build, shoulder-length dark brown ' +
        'hair, natural light-medium skin tone, calm neutral expression',
    ),
  /** Description of the male model. */
  male: z
    .string()
    .min(1)
    .default(
      'a male fashion model in his mid-20s, athletic build, short dark brown hair, natural ' +
        'light-medium skin tone, calm neutral expression',
    ),
});

const RetryConfig = z.object({
  /**
   * Total attempts per image, including the first try. Retries only ever happen
   * for failures we are sure were NOT billed (rate limits, connection-refused);
   * a failure that may have generated an image is never retried automatically.
   */
  maxAttempts: z.number().int().min(1).max(20).default(3),
  /** Wait before the first retry, in milliseconds. */
  initialDelayMs: z.number().int().min(100).max(600_000).default(2_000),
  /** Never wait longer than this between retries, in milliseconds. */
  maxDelayMs: z.number().int().min(1_000).max(1_800_000).default(60_000),
  /** Each retry waits this many times longer than the last (2 = double). */
  backoffFactor: z.number().min(1).max(10).default(2),
});

const PathsConfig = z.object({
  products: z.string().min(1).default('products'),
  prompts: z.string().min(1).default('prompts'),
  output: z.string().min(1).default('output'),
  logs: z.string().min(1).default('logs'),
  csv: z.string().min(1).default('products.csv'),
});

const OpenAIConfig = z.object({
  /** Image model. gpt-image-1 is the only model that edits a source photo. */
  model: z.string().min(1).default('gpt-image-1'),
  size: ImageSize.default('1024x1024'),
  quality: ImageQuality.default('high'),
  /**
   * How faithfully the model preserves fine detail from the uploaded photo.
   * 'high' keeps logos, textures and small features accurate (recommended for
   * products); it costs slightly more per image. 'low' is cheaper but looser.
   */
  inputFidelity: z.enum(['high', 'low']).default('high'),
  /** File format of the generated images. */
  outputFormat: z.enum(['png', 'jpeg', 'webp']).default('png'),
  /**
   * Number of in-progress preview events streamed while an image generates.
   * These previews are part of the SAME generation (no extra cost) and are what
   * keep the network connection alive so long generations do not get dropped.
   * 0 disables them (not recommended).
   */
  partialImages: z.number().int().min(0).max(3).default(2),
});

/**
 * Guardrails that protect the client's OpenAI credits from a runaway failure.
 * These exist because image generation is billed per call and is NOT free to
 * retry — so the app must stop quickly when something is systematically wrong.
 */
const SafetyConfig = z.object({
  /**
   * When true, the very first image of a run is generated ALONE. If it fails,
   * the whole run stops immediately — so a broken setup costs one image, not
   * hundreds. Strongly recommended.
   */
  canary: z.boolean().default(true),
  /**
   * Stop the entire run after this many failures happen in a row (a "circuit
   * breaker"). Protects against burning credits when the API or network is
   * having a bad day. Set to 0 to disable (not recommended).
   */
  maxConsecutiveFailures: z.number().int().min(0).max(10_000).default(3),
});

/**
 * The complete, validated config. `.strict()` is deliberately NOT used at the
 * top level for `paths`/`openai` so a typo in an unknown key surfaces clearly
 * below; instead we reject unknown top-level keys to catch spelling mistakes
 * early (e.g. "concurency").
 */
export const ConfigSchema = z
  .object({
    openai: OpenAIConfig.default({}),
    generation: z
      .object({
        images: z
          .array(ViewConfig)
          .min(1, 'You must define at least one image view under "generation.images".'),
      })
      .default({
        images: [
          {
            id: 'flat',
            label: 'Flat',
            mode: 'variation',
            basedOn: null,
            appliesTo: ['clothing', 'footwear'],
            promptInstruction:
              'A flat, front-facing product-catalogue photo on a plain seamless white or light beige background.',
            enabled: true,
          },
        ],
      }),
    /** How many products to work on at the same time (each product runs its shots in order). */
    concurrency: z.number().int().min(1).max(20).default(2),
    retries: RetryConfig.default({}),
    safety: SafetyConfig.default({}),
    /** Model descriptions for on-model clothing shots. */
    models: ModelsConfig.default({}),
    /** Categories treated as footwear (product-only, no human model). */
    footwearCategories: z.array(z.string().min(1)).default(['shoe', 'sneaker', 'sandal']),
    /**
     * Categories worn on the LOWER body (trousers, jeans, shorts, skirts...).
     * For these, on-model shots crop in on the waist-and-legs area instead of the
     * chest, so the bottoms stay the focus. All other clothing focuses the torso.
     */
    lowerBodyCategories: z
      .array(z.string().min(1))
      .default(['lower', 'bottom', 'bottoms', 'pants', 'trouser', 'trousers', 'jeans', 'joggers', 'shorts', 'skirt', 'leggings', 'chinos', 'cargo']),
    /**
     * Give up on a single API call after this many milliseconds. Streaming keeps
     * the connection alive, so this is a generous overall ceiling (default 5 min)
     * rather than an idle timeout.
     */
    timeoutMs: z.number().int().min(5_000).max(1_800_000).default(300_000),
    paths: PathsConfig.default({}),
  })
  .strict(
    'config.json contains an unknown top-level setting. Check for spelling mistakes (valid keys: ' +
      'openai, generation, concurrency, retries, safety, models, footwearCategories, lowerBodyCategories, timeoutMs, paths).',
  );

/** The parsed config type, inferred from the schema so it can never drift. */
export type AppConfig = z.infer<typeof ConfigSchema>;
