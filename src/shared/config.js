import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function loadJsonConfig(path) {
  const content = await readFile(resolve(path), "utf8");
  return JSON.parse(content);
}
