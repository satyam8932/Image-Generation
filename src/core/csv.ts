/**
 * Reads products.csv into a clean, validated list of Product objects.
 *
 * The CSV is the client's control panel: one row per product photo. We are
 * deliberately forgiving about header spelling (case, spaces vs underscores)
 * because a human types this in Excel, but strict about the two things that
 * actually matter: every row needs a `filename` and a `category`.
 *
 * Any columns beyond the known ones are preserved as "extra fields" and still
 * flow into the prompt, so the client can add their own attributes freely.
 */
import { readFile } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { FriendlyError } from './errors.js';
import type { Product } from './types.js';

/** Maps a normalized header to a known Product property. */
const KNOWN_COLUMNS: Record<string, keyof Product> = {
  filename: 'filename',
  category: 'category',
  product_name: 'productName',
  gender: 'gender',
  primary_color: 'primaryColor',
  secondary_color: 'secondaryColor',
  material: 'material',
  brand: 'brand',
  special_features: 'specialFeatures',
  generation_notes: 'generationNotes',
  background: 'background',
};

/** Normalizes a header cell: lowercase, trimmed, spaces/dashes -> underscore. */
function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** Builds an empty product with all string fields defaulted to "". */
function emptyProduct(): {
  -readonly [K in keyof Product]: Product[K] extends string ? string : Record<string, string>;
} {
  return {
    filename: '',
    category: '',
    productName: '',
    gender: '',
    primaryColor: '',
    secondaryColor: '',
    material: '',
    brand: '',
    specialFeatures: '',
    generationNotes: '',
    background: '',
    extraFields: {},
  };
}

/**
 * Loads and validates the CSV file.
 *
 * @throws FriendlyError for a missing file, an empty file, or rows that are
 *         missing a filename/category, or duplicate filenames.
 */
export async function loadProducts(csvPath: string): Promise<Product[]> {
  let text: string;
  try {
    text = await readFile(csvPath, 'utf8');
  } catch {
    throw new FriendlyError('The products CSV file was not found.', {
      details: [`Expected it here: ${csvPath}`],
      hint: 'Run "npm run setup" to create a starter products.csv.',
    });
  }

  // Strip a UTF-8 BOM that Excel loves to add, which would corrupt the first header.
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  let rows: Record<string, string>[];
  try {
    rows = parse(text, {
      columns: (header: string[]) => header.map(normalizeHeader),
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as Record<string, string>[];
  } catch (cause) {
    throw new FriendlyError('The products CSV could not be read.', {
      details: [
        'The file may be open in Excel, or a row may have mismatched quotes.',
        `File: ${csvPath}`,
      ],
      hint: 'Close the file in Excel and check for stray quote marks, then run again.',
      cause,
    });
  }

  if (rows.length === 0) {
    throw new FriendlyError('The products CSV has no product rows.', {
      details: ['It appears to contain only a header line, or nothing at all.'],
      hint: 'Add one row per product photo, then run again. See CSV_GUIDE.md for the format.',
    });
  }

  const products: Product[] = [];
  const problems: string[] = [];
  const seen = new Map<string, number>();

  rows.forEach((row, index) => {
    const rowNumber = index + 2; // +1 for zero-index, +1 for the header line.
    const product = emptyProduct();

    for (const [rawHeader, rawValue] of Object.entries(row)) {
      const value = (rawValue ?? '').trim();
      const known = KNOWN_COLUMNS[rawHeader];
      if (known) {
        if (known === 'extraFields') continue;
        product[known] = value;
      } else if (rawHeader && value) {
        // Keep the readable header (spaces restored) for prompt output.
        const label = rawHeader.replace(/_/g, ' ');
        product.extraFields[label] = value;
      }
    }

    if (!product.filename) {
      problems.push(`Row ${rowNumber}: missing "filename".`);
      return;
    }
    if (!product.category) {
      problems.push(`Row ${rowNumber} (${product.filename}): missing "category".`);
      return;
    }

    const key = product.filename.toLowerCase();
    const firstSeen = seen.get(key);
    if (firstSeen !== undefined) {
      problems.push(
        `Row ${rowNumber}: duplicate filename "${product.filename}" (already used on row ${firstSeen}).`,
      );
      return;
    }
    seen.set(key, rowNumber);

    products.push({
      filename: product.filename,
      category: product.category.toLowerCase(),
      productName: product.productName,
      gender: product.gender,
      primaryColor: product.primaryColor,
      secondaryColor: product.secondaryColor,
      material: product.material,
      brand: product.brand,
      specialFeatures: product.specialFeatures,
      generationNotes: product.generationNotes,
      background: product.background,
      extraFields: product.extraFields,
    });
  });

  if (problems.length > 0) {
    throw new FriendlyError('The products CSV has some rows that need fixing.', {
      details: problems,
      hint: 'Fix the rows listed above (see CSV_GUIDE.md), then run again.',
    });
  }

  return products;
}
