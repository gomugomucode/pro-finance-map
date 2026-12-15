import { existsSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

let loaded = false;

export function ensureNeonEnvLoaded(): void {
  if (loaded || typeof window !== "undefined") return;
  loaded = true;

  const candidates = [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), "../.env.local"),
    path.resolve(process.cwd(), "../../.env.local"),
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../.env"),
  ];

  for (const filePath of candidates) {
    if (existsSync(filePath)) {
      dotenv.config({ path: filePath, override: false, quiet: true });
    }
  }
}

ensureNeonEnvLoaded();
