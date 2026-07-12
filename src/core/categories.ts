/**
 * Small, pure helpers for classifying products and choosing a model.
 *
 * Two product classes drive which views run: "clothing" gets on-model shots,
 * "footwear" stays product-only (per the client's decision). Which categories
 * count as footwear is configurable, so a new category (e.g. "boot") can be
 * added without code changes.
 */
import type { Product, ProductClass } from './types.js';

/** Categories treated as footwear (product-only, no human model) by default. */
export const DEFAULT_FOOTWEAR_CATEGORIES = ['shoe', 'sneaker', 'sandal'] as const;

/** The model gender used for on-model shots. */
export type ModelGender = 'male' | 'female';

/**
 * Which part of the body a garment is worn on. Drives how tightly on-model shots
 * crop: "upper" focuses the torso, "lower" focuses the waist-and-legs.
 */
export type GarmentRegion = 'upper' | 'lower';

/** Classifies a product's category as clothing or footwear. */
export function productClass(category: string, footwear: ReadonlySet<string>): ProductClass {
  return footwear.has(category.trim().toLowerCase()) ? 'footwear' : 'clothing';
}

/** Decides whether a garment is worn on the lower body (bottoms) or upper body. */
export function garmentRegion(category: string, lowerBody: ReadonlySet<string>): GarmentRegion {
  return lowerBody.has(category.trim().toLowerCase()) ? 'lower' : 'upper';
}

/** Category-based default gender when the CSV does not specify one. */
const CATEGORY_DEFAULT_GENDER: Record<string, ModelGender> = {
  'men-tshirt': 'male',
  'women-tshirt': 'female',
  dress: 'female',
};

/**
 * Chooses the model gender for a product.
 * The CSV `gender` column wins; otherwise a per-category default is used;
 * otherwise the supplied fallback.
 */
export function resolveGender(product: Product, fallback: ModelGender): ModelGender {
  const raw = product.gender.trim().toLowerCase();
  if (/(^|\b)(men|man|male|boys?|m)($|\b)/.test(raw)) return 'male';
  if (/(^|\b)(women|woman|female|ladies|girls?|f|w)($|\b)/.test(raw)) return 'female';

  const byCategory = CATEGORY_DEFAULT_GENDER[product.category.trim().toLowerCase()];
  return byCategory ?? fallback;
}
