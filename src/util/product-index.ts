/**
 * Builds a case-insensitive index of the product photos on disk.
 *
 * Windows filesystems are case-insensitive but the CSV is typed by a human, so
 * "Shoe001.JPG" in the CSV must still match "shoe001.jpg" on disk. We index the
 * folder once and look products up by lowercased basename, which is fast and
 * avoids a filesystem hit per row.
 */
import { readdir } from 'node:fs/promises';
import path from 'node:path';

/** File extensions we accept as product photos. */
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export interface ProductIndex {
  /** lowercased filename -> absolute path on disk. */
  readonly byName: ReadonlyMap<string, string>;
  /** Count of image files found (for reporting). */
  readonly imageCount: number;
}

/** Reads the products directory and indexes its image files. */
export async function indexProductsDir(dir: string): Promise<ProductIndex> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return { byName: new Map(), imageCount: 0 };
  }

  const byName = new Map<string, string>();
  for (const entry of entries) {
    if (IMAGE_EXTENSIONS.has(path.extname(entry).toLowerCase())) {
      byName.set(entry.toLowerCase(), path.join(dir, entry));
    }
  }
  return { byName, imageCount: byName.size };
}

/**
 * Resolves a CSV filename to an actual file path.
 * Tries the exact name first, then the name with each supported extension
 * (so a CSV entry of "shoe001" matches "shoe001.png").
 */
export function resolveSourceImage(index: ProductIndex, filename: string): string | undefined {
  const lower = filename.toLowerCase();
  const direct = index.byName.get(lower);
  if (direct) return direct;

  if (!path.extname(lower)) {
    for (const ext of IMAGE_EXTENSIONS) {
      const withExt = index.byName.get(`${lower}${ext}`);
      if (withExt) return withExt;
    }
  }
  return undefined;
}
