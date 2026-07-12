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

/** Classifies a product's category as clothing or footwear. */
export function productClass(category: string, footwear: ReadonlySet<string>): ProductClass {
  return footwear.has(category.trim().toLowerCase()) ? 'footwear' : 'clothing';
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
