import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "__pycache__",
  ".pytest_cache",
]);

export function resolveSafePath(cwd: string, relativePath: string): string {
  if (relativePath.trim().length === 0) {
    throw new Error("Path must not be empty");
  }
  const root = path.resolve(cwd);
  const resolved = path.resolve(root, relativePath);
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Access denied: "${relativePath}" escapes workspace root`);
  }
  return resolved;
}

export async function listWorkspaceFiles(
  cwd: string,
  subDir: string = ".",
): Promise<string[]> {
  const root = path.resolve(cwd);
  const startDir = resolveSafePath(root, subDir);
  const results: string[] = [];

  async function walk(current: string): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        results.push(path.relative(root, fullPath));
      }
    }
  }

  await walk(startDir);
  results.sort();
  return results;
}

export async function readWorkspaceFile(
  cwd: string,
  relativePath: string,
): Promise<string> {
  const target = resolveSafePath(cwd, relativePath);
  return readFile(target, "utf8");
}

export async function writeWorkspaceFile(
  cwd: string,
  relativePath: string,
  content: string,
  allowEdits: boolean,
): Promise<string> {
  if (!allowEdits) {
    throw new Error(
      `Write blocked: permission mode is read-only ("plan"). Cannot edit "${relativePath}".`,
    );
  }
  const target = resolveSafePath(cwd, relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, "utf8");
  return `Updated ${relativePath} (${content.length} bytes)`;
}
