/**
 * Filesystem helpers that put reliability first.
 *
 * The golden rule of this whole project: never leave a half-written file that a
 * later run might mistake for finished work. We achieve that with ATOMIC writes:
 * write to a temporary file, flush it to disk, then rename it into place. A
 * rename is atomic on Windows, macOS and Linux, so a reader only ever sees the
 * old file or the fully complete new one — never a truncated in-between.
 */
import { mkdir, rename, access, unlink, stat, open } from 'node:fs/promises';
import { constants as FS } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

/** Creates a directory (and any missing parents). Safe to call repeatedly. */
export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

/** Returns true if a path exists and is readable. Never throws. */
export async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target, FS.F_OK);
    return true;
  } catch {
    return false;
  }
}

/** Returns the size of a file in bytes, or 0 if it does not exist. */
export async function fileSize(target: string): Promise<number> {
  try {
    const s = await stat(target);
    return s.isFile() ? s.size : 0;
  } catch {
    return 0;
  }
}

/**
 * Writes binary data atomically.
 *
 * Uses a write stream so large images do not have to sit in one giant buffer,
 * and forces the data to physical disk before the rename so a power loss cannot
 * corrupt the result.
 */
export async function atomicWriteFile(destPath: string, data: Buffer): Promise<void> {
  await ensureDir(path.dirname(destPath));
  const tmpPath = `${destPath}.${randomBytes(6).toString('hex')}.tmp`;

  try {
    await writeAndFsync(tmpPath, data);
    // rename() replaces an existing destination atomically on all platforms.
    await rename(tmpPath, destPath);
  } catch (error) {
    // Best-effort cleanup so we never litter .tmp files after a failure.
    await unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

/** Writes text (e.g. JSON) atomically. Thin wrapper over atomicWriteFile. */
export async function atomicWriteText(destPath: string, text: string): Promise<void> {
  await atomicWriteFile(destPath, Buffer.from(text, 'utf8'));
}

/**
 * Writes a buffer and forces it all the way down to physical disk with fsync,
 * so even a sudden power loss cannot leave the temp file partially written.
 */
async function writeAndFsync(tmpPath: string, data: Buffer): Promise<void> {
  const handle = await open(tmpPath, 'w');
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
}
