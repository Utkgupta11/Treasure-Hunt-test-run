// Locates the PRIVATE Final Hunt data file for local tests. The file is never committed (see .gitignore).
// Order: FINAL_DATA_FILE (absolute or relative path), otherwise ./FINAL_HUNT_DATA.private.json in the repository root.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_DATA_FILE = path.join(root, "FINAL_HUNT_DATA.private.json");
export function dataFilePath({ required = true } = {}) {
  const p = process.env.FINAL_DATA_FILE ? path.resolve(process.env.FINAL_DATA_FILE) : DEFAULT_DATA_FILE;
  if (fs.existsSync(p)) return p;
  if (!required) return null;
  console.error("Private Final Hunt data file not found.\n  Looked for: " + p + "\n  Put FINAL_HUNT_DATA.private.json in the repository root (it is git-ignored), or set FINAL_DATA_FILE to its path.\n  The file must never be committed.");
  process.exit(2);
}
