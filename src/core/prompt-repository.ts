/**
 * Loads the per-category prompt files (prompts/shoe.md, prompts/dress.md, ...).
 *
 * The design goal from the brief: "If the client wants to improve Shoes later,
 * they edit ONE markdown file." So each product category maps to exactly one
 * markdown file, loaded on demand and cached for the run.
 *
 * We look the file up by the category name from the CSV (lowercased), so a CSV
 * category of "Men T-Shirt" resolves to prompts/men-t-shirt.md. To be forgiving,
 * we also accept a few obvious spelling variants (spaces vs dashes).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathExists } from '../util/fs-safe.js';
import { FriendlyError } from './errors.js';

export class PromptRepository {
  private readonly cache = new Map<string, string>();

  constructor(private readonly promptsDir: string) {}

  /**
   * Returns the candidate file names we will try for a category, in order.
   * "men t-shirt" -> ["men t-shirt.md", "men-t-shirt.md", "men_t_shirt.md"].
   */
  private candidatesFor(category: string): string[] {
    const base = category.trim().toLowerCase();
    const dashed = base.replace(/[\s_]+/g, '-');
    const underscored = base.replace(/[\s-]+/g, '_');
    const spaced = base.replace(/[-_]+/g, ' ');
    return [...new Set([base, dashed, underscored, spaced])].map((n) => `${n}.md`);
  }

  /** The path we recommend the client create, when a category file is missing. */
  expectedPathFor(category: string): string {
    const dashed = category.trim().toLowerCase().replace(/[\s_]+/g, '-');
    return path.join(this.promptsDir, `${dashed}.md`);
  }

  /** Returns true if a prompt file exists for the category. */
  async has(category: string): Promise<boolean> {
    for (const name of this.candidatesFor(category)) {
      if (await pathExists(path.join(this.promptsDir, name))) return true;
    }
    return false;
  }

  /**
   * Loads the markdown prompt for a category.
   * @throws FriendlyError if no matching file exists.
   */
  async load(category: string): Promise<string> {
    const cached = this.cache.get(category);
    if (cached !== undefined) return cached;

    for (const name of this.candidatesFor(category)) {
      const full = path.join(this.promptsDir, name);
      if (await pathExists(full)) {
        const content = (await readFile(full, 'utf8')).trim();
        this.cache.set(category, content);
        return content;
      }
    }

    throw new FriendlyError(`No prompt file found for category "${category}".`, {
      details: [`Expected a file like: ${this.expectedPathFor(category)}`],
      hint: 'Create that markdown file (copy an existing one as a starting point), then run again.',
    });
  }
}
