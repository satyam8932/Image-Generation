/**
 * The single validation gate before any image is generated.
 *
 * It cross-checks the three things that must line up — the CSV rows, the photos
 * on disk, and the category prompt files — and reports EVERY problem at once, so
 * the client fixes them in one pass instead of discovering them one run at a
 * time. If anything essential is missing it throws a FriendlyError; otherwise it
 * returns products paired with their verified source-image paths.
 */
import type { ResolvedConfig } from '../config/loader.js';
import type { Product } from './types.js';
import { FriendlyError } from './errors.js';
import { PromptRepository } from './prompt-repository.js';
import { indexProductsDir, resolveSourceImage, type ProductIndex } from '../util/product-index.js';

export interface ResolvedProduct {
  readonly product: Product;
  readonly sourceImagePath: string;
}

export interface PreparedProducts {
  readonly products: readonly ResolvedProduct[];
  /** Non-fatal notes worth showing (e.g. photos on disk with no CSV row). */
  readonly warnings: readonly string[];
}

/**
 * Verifies that every product has a photo and every category has a prompt file.
 *
 * @throws FriendlyError listing all missing photos and missing prompt files.
 */
export async function prepareProducts(
  config: ResolvedConfig,
  products: readonly Product[],
): Promise<PreparedProducts> {
  const index = await indexProductsDir(config.paths.products);
  const prompts = new PromptRepository(config.paths.prompts);

  const resolved: ResolvedProduct[] = [];
  const missingImages: string[] = [];
  const usedFiles = new Set<string>();

  for (const product of products) {
    const source = resolveSourceImage(index, product.filename);
    if (!source) {
      missingImages.push(`  • ${product.filename} (row for "${product.productName || product.category}")`);
      continue;
    }
    usedFiles.add(source.toLowerCase());
    resolved.push({ product, sourceImagePath: source });
  }

  // Check each distinct category has a prompt file exactly once.
  const categories = [...new Set(products.map((p) => p.category))];
  const missingPrompts: string[] = [];
  for (const category of categories) {
    if (!(await prompts.has(category))) {
      missingPrompts.push(`  • ${category}  ->  create ${prompts.expectedPathFor(category)}`);
    }
  }

  const problems: string[] = [];
  if (missingImages.length > 0) {
    problems.push(
      `Missing product photos (${missingImages.length}). These CSV rows have no matching file in ` +
        `${config.paths.products}:`,
      ...missingImages,
    );
  }
  if (missingPrompts.length > 0) {
    if (problems.length > 0) problems.push('');
    problems.push(
      `Missing prompt files (${missingPrompts.length}). These categories from the CSV have no prompt:`,
      ...missingPrompts,
    );
  }

  if (problems.length > 0) {
    throw new FriendlyError('Some products cannot be generated yet.', {
      details: problems,
      hint:
        'Add the missing photos to the products folder and/or create the missing prompt files, ' +
        'then run again. Run "npm run doctor" any time to re-check.',
    });
  }

  return { products: resolved, warnings: unusedPhotoWarnings(index, usedFiles) };
}

/** Warns about photos present on disk that no CSV row references. */
function unusedPhotoWarnings(index: ProductIndex, usedFiles: Set<string>): string[] {
  const orphans: string[] = [];
  for (const [name, fullPath] of index.byName) {
    if (!usedFiles.has(fullPath.toLowerCase())) orphans.push(name);
  }
  if (orphans.length === 0) return [];
  const preview = orphans.slice(0, 5).join(', ');
  const more = orphans.length > 5 ? `, and ${orphans.length - 5} more` : '';
  return [
    `${orphans.length} photo(s) in the products folder are not listed in the CSV and will be ignored: ${preview}${more}.`,
  ];
}
