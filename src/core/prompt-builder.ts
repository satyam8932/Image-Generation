/**
 * Assembles the prompt sent to the image model for one product + one view.
 *
 * The app now produces a NEW design variation of each product and shows it
 * consistently across a flat shot and (for clothing) on-model angles. So there
 * are three kinds of prompt, chosen by the view's `mode`:
 *
 *   - "variation": the anchor. Take the original photo and invent a DIFFERENT
 *     colourway/design of the same type of product, as a genuinely FLAT product
 *     shot (never puffed/inflated), on a plain catalogue background.
 *   - "wear": take the already-generated product image and show it worn by a
 *     model, keeping the product identical.
 *   - "reangle": re-photograph the SAME product (and model, for clothing) from a
 *     different angle, changing nothing but the camera.
 *
 * Every image, including on-model shots, uses a plain white/beige studio
 * background — this is a product catalogue, not a lifestyle scene.
 */
import type { Product, ProductClass, ViewSpec } from './types.js';
import type { GarmentRegion, ModelGender } from './categories.js';

export interface BuildPromptParams {
  readonly product: Product;
  readonly view: ViewSpec;
  /** Clothing vs footwear — controls the flat-not-puffed rule (clothing only). */
  readonly productClass: ProductClass;
  /** The category markdown (design cues), already loaded. */
  readonly categoryPrompt: string;
  /** Chosen model gender (only used for on-model shots). */
  readonly gender: ModelGender;
  /** Description of the model to use (only used for the first on-model shot). */
  readonly modelDescription: string;
  /** True when this shot shows the product on a human model. */
  readonly isModelShot: boolean;
  /** Whether the garment is worn on the upper or lower body (on-model crop). */
  readonly garmentRegion: GarmentRegion;
  /**
   * The resolved background/scene for this shot (already chosen from the view's
   * options or the CSV). Empty string means "use a sensible default". Ignored for
   * reangle shots, which keep the background of the image they chain from.
   */
  readonly background: string;
}

/** Shared styling line used by every shot. */
const STYLE_RULE = [
  'STYLE: photorealistic, professional product-catalogue photography — shot on an 85mm lens with soft, even',
  'studio lighting, sharp focus and true-to-life colour. Render natural, realistic skin texture and fabric',
  'detail; avoid plastic-looking or over-smoothed skin, waxy faces and heavy retouching. No text, no',
  'watermarks, no logos on the background, no clutter.',
].join('\n');

/** Framing for product-only shots (flat garment, footwear): whole item in frame, never cropped. */
const PRODUCT_FRAMING = [
  'FRAMING: fill the frame — the product is close to the camera and takes up most of the image, yet stays FULLY',
  'inside the frame with only a small, even margin (never cropped or touching the edges). Keep a natural,',
  'consistent, real-world scale between the product and the background — do not shrink or enlarge either.',
].join('\n');

/**
 * Framing for on-model shots: crop in TIGHT on the featured garment so it is the
 * clear focus. The model is a stand-in, not the subject, so a full head-to-toe
 * body shot (which makes the garment look small and distant) is wrong here.
 *
 * The crop follows WHERE the garment is worn: an upper-body piece (shirt, jacket)
 * focuses the torso and lets the head and legs fall outside the frame; a lower-body
 * piece (trousers, skirt) focuses the waist-and-legs and lets the head and upper
 * torso fall outside the frame.
 */
function modelFraming(region: GarmentRegion): string {
  if (region === 'lower') {
    return [
      'FRAMING: shoot as a CLOSE-UP centred on the featured BOTTOMS — the garment worn on the LOWER body (waist,',
      'hips and legs) — so it fills most of the frame and is the clear focus. Move the camera IN, low onto the',
      "lower body — do NOT show the full body head-to-toe. It is expected and fine that the model's head and upper",
      'torso are cropped out above the top edge; only the lower-body area wearing the bottoms needs to be shown.',
      'Keep the bottoms sharp, well-lit and un-cropped left-to-right.',
    ].join('\n');
  }
  return [
    'FRAMING: shoot as a CLOSE-UP centred on the featured garment worn on the UPPER body (chest and torso) so it',
    'fills most of the frame and is the clear focus. Move the camera IN close — do NOT show the full body',
    "head-to-toe. It is expected and fine that the model's head and legs are cropped out by the top and bottom",
    'edges; only the torso area wearing the garment needs to be shown. Keep the garment sharp, well-lit and',
    'un-cropped left-to-right.',
  ].join('\n');
}

/** Universal quality rules for product-only shots (style + no-crop framing). */
const QUALITY_RULES = [STYLE_RULE, PRODUCT_FRAMING].join('\n');

/** Quality rules for on-model shots (style + tight garment-focused framing). */
function modelQualityRules(region: GarmentRegion): string {
  return [STYLE_RULE, modelFraming(region)].join('\n');
}

/** Background rule for on-model shots when we want to match the original scene. */
const MATCH_SCENE_REFERENCE = [
  'BACKGROUND & SETTING: a SECOND reference image is provided showing the original scene. Place the model in a',
  'similar real-world environment and background style to that reference (same kind of place — e.g. a clean',
  'home interior, studio, or street). Use the second image ONLY for the environment and mood; do NOT copy any',
  'person, face, body or product from it.',
].join('\n');

/** Builds the "BACKGROUND & SETTING" line for a shot. */
function backgroundLine(background: string, fallback: string): string {
  const scene = background.trim() || fallback;
  return `BACKGROUND & SETTING: ${scene}. The product stays the clear hero, fully in frame and in sharp focus.`;
}

/** Replaces {{token}} placeholders in the category markdown from the CSV row. */
function fillPlaceholders(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z0-9_ -]+?)\s*\}\}/gi, (_m, rawKey: string) => {
    const key = rawKey.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return values[key] ?? '';
  });
}

/** Flattens a Product into the token map used for placeholder substitution. */
function tokenMap(product: Product): Record<string, string> {
  const map: Record<string, string> = {
    filename: product.filename,
    category: product.category,
    product_name: product.productName,
    gender: product.gender,
    primary_color: product.primaryColor,
    secondary_color: product.secondaryColor,
    material: product.material,
    brand: product.brand,
    special_features: product.specialFeatures,
    generation_notes: product.generationNotes,
  };
  for (const [label, value] of Object.entries(product.extraFields)) {
    map[label.toLowerCase().replace(/[\s-]+/g, '_')] = value;
  }
  return map;
}

/** Lists the original product's attributes, so the variation can differ from them. */
function originalReferenceBlock(product: Product): string {
  const rows: Array<[string, string]> = [
    ['Type', product.category],
    ['Original name', product.productName],
    ['Original primary colour', product.primaryColor],
    ['Original secondary colour', product.secondaryColor],
    ['Material', product.material],
    ['Special features', product.specialFeatures],
  ];
  for (const [label, value] of Object.entries(product.extraFields)) rows.push([label, value]);

  const lines = rows.filter(([, v]) => v.trim().length > 0).map(([l, v]) => `- ${l}: ${v}`);
  if (lines.length === 0) return '';
  return [
    'ORIGINAL PRODUCT (reference — your version must differ in COLOUR and PATTERN only, and stay the exact same',
    'type/shape of product):',
    ...lines,
  ].join('\n');
}

/** The master instruction block for the anchor "variation" shot. */
function variationMaster(product: Product, isClothing: boolean): string {
  const category = product.category || 'product';
  const lines = [
    'You are a product photographer creating a NEW COLOUR/PATTERN variation of a REAL product.',
    `The uploaded photo shows a ${category}. Recreate the SAME product — the same type of item, the same overall`,
    'shape, silhouette, cut, length and construction, and the same way it is worn — but in a clearly DIFFERENT',
    'colourway and surface design.',
    '',
    'KEEP the kind/category of product and its shape exactly. Do NOT turn it into a different item:',
    '  e.g. trousers stay trousers (never a skirt or shorts); a two-piece stays two pieces; long sleeves stay',
    '  long sleeves; a low-top shoe stays a low-top shoe. Take the structure directly from the uploaded photo.',
    'KEEP the SAME NUMBER of items shown in the photo. If the photo shows a PAIR of shoes, show BOTH shoes;',
    '  never reduce a pair to a single shoe.',
    'CHANGE only the colour(s) and any print, pattern or graphic (small trim tweaks are fine).',
  ];
  if (isClothing) {
    lines.push(
      '',
      'Present it as a FLAT product shot: the garment laid flat and photographed straight-on. It MUST look',
      'naturally flat and empty, like a garment lying flat on a surface — NOT puffed up, inflated or filled out',
      'as if an invisible body were inside. No mannequin, no body, no hanger.',
    );
  }
  return lines.join('\n');
}

/** The master instruction block for the first on-model shot. */
function wearMaster(product: Product, modelDescription: string): string {
  const category = product.category || 'garment';
  return [
    `Put the EXACT ${category} shown in the product image onto a real human model: ${modelDescription}.`,
    'Keep the garment IDENTICAL — same colour, design, pattern, graphics, logos, trims and proportions.',
    'Do not redesign it; show it worn with a natural, well-fitted drape and a confident, relaxed pose.',
    'Frame it as a close-up on the garment so it stays the clear hero in sharp focus.',
  ].join('\n');
}

/** The master instruction block for a re-angle shot (model or product). */
function reangleMaster(product: Product, isModelShot: boolean): string {
  const category = product.category || 'product';
  if (isModelShot) {
    return [
      `The uploaded image shows a model wearing a ${category}.`,
      'Regenerate the SAME model and the SAME product, completely unchanged, from a different camera angle.',
      'The model must look IDENTICAL — same face, hairstyle, hair colour, skin tone, body and styling — and the',
      'product must be IDENTICAL in colour and design. ONLY the direction the model is turned changes; apply the',
      'exact turn described below and make it clearly visible (do NOT keep the model front-facing).',
    ].join('\n');
  }
  return [
    `The uploaded image shows a ${category}.`,
    'Show the SAME product, identical in colour, design and every detail, from a different camera angle.',
    'Nothing about the product changes except the camera angle. Keep it a flat, realistic product shot.',
  ].join('\n');
}

/**
 * Produces the complete prompt for one product and one view.
 */
export function buildPrompt(params: BuildPromptParams): string {
  const { product, view, categoryPrompt, modelDescription, isModelShot, background, productClass, garmentRegion } =
    params;
  const guidance = fillPlaceholders(categoryPrompt, tokenMap(product)).trim();
  const notes = product.generationNotes.trim();

  const sections: string[] = [];

  if (view.mode === 'variation') {
    sections.push(variationMaster(product, productClass === 'clothing'));
    sections.push(`SHOT FRAMING — ${view.label}:\n${view.promptInstruction}`);
    sections.push(backgroundLine(background, 'a clean, plain seamless studio background (soft white or light beige)'));
    sections.push(QUALITY_RULES);
    if (guidance) sections.push(`DESIGN CUES FOR THIS CATEGORY:\n${guidance}`);
    const original = originalReferenceBlock(product);
    if (original) sections.push(original);
    if (notes) sections.push(`DESIGN DIRECTION FROM THE SELLER:\n${notes}`);
  } else if (view.mode === 'wear') {
    sections.push(wearMaster(product, modelDescription));
    sections.push(`SHOT FRAMING — ${view.label}:\n${view.promptInstruction}`);
    // If the seller named a background, use it; otherwise match the original
    // photo's environment (passed as a second reference image).
    sections.push(background ? backgroundLine(background, background) : MATCH_SCENE_REFERENCE);
    sections.push(modelQualityRules(garmentRegion));
    if (notes) sections.push(`EXTRA NOTES:\n${notes}`);
  } else {
    sections.push(reangleMaster(product, isModelShot));
    sections.push(`SHOT FRAMING — ${view.label}:\n${view.promptInstruction}`);
    // Re-angle shots keep the chained image's background; do not introduce a new one.
    sections.push('BACKGROUND & SETTING: keep the EXACT same background and setting as the uploaded image.');
    sections.push(isModelShot ? modelQualityRules(garmentRegion) : QUALITY_RULES);
  }

  return sections.filter((s) => s.trim().length > 0).join('\n\n');
}
