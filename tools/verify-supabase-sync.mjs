#!/usr/bin/env node

/**
 * ============================================================
 * LEDGERLY SUPABASE MIGRATION SYNCHRONIZATION VERIFIER
 * ============================================================
 * Compares ledgerly-web/supabase/migrations vs ledgerly-mobile/supabase/migrations
 * to enforce 100% schema parity and prevent migration drift.
 *
 * Rules verified:
 * 1. Exact same file count
 * 2. Exact same filenames and chronological ordering
 * 3. Exact same byte-for-byte / SHA-256 content parity
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

export function getFileSha256(filePath) {
  const content = fs.readFileSync(filePath);
  // Normalize Windows CRLF to LF for deterministic hash parity across environments
  const normalized = content.toString("utf8").replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function verifySupabaseSync(options = {}) {
  const webDir = options.webDir || path.join(ROOT_DIR, "ledgerly-web", "supabase", "migrations");
  const mobileDir = options.mobileDir || path.join(ROOT_DIR, "ledgerly-mobile", "supabase", "migrations");

  const errors = [];
  const warnings = [];

  if (!fs.existsSync(webDir)) {
    errors.push(`Web migrations directory not found: ${webDir}`);
  }
  if (!fs.existsSync(mobileDir)) {
    errors.push(`Mobile migrations directory not found: ${mobileDir}`);
  }

  if (errors.length > 0) {
    return {
      passed: false,
      webCount: 0,
      mobileCount: 0,
      errors,
      warnings,
    };
  }

  const webFiles = fs
    .readdirSync(webDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const mobileFiles = fs
    .readdirSync(mobileDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const missingInMobile = webFiles.filter((f) => !mobileFiles.includes(f));
  const missingInWeb = mobileFiles.filter((f) => !webFiles.includes(f));

  if (missingInMobile.length > 0) {
    errors.push(`Missing migrations in mobile: ${missingInMobile.join(", ")}`);
  }
  if (missingInWeb.length > 0) {
    errors.push(`Missing migrations in web: ${missingInWeb.join(", ")}`);
  }

  // Check ordering
  const minLength = Math.min(webFiles.length, mobileFiles.length);
  for (let i = 0; i < minLength; i++) {
    if (webFiles[i] !== mobileFiles[i]) {
      errors.push(`Ordering mismatch at index ${i}: Web has "${webFiles[i]}", Mobile has "${mobileFiles[i]}"`);
    }
  }

  if (webFiles.length !== mobileFiles.length) {
    errors.push(`Count mismatch: Web has ${webFiles.length} migrations, Mobile has ${mobileFiles.length} migrations.`);
  }

  // Check SHA-256 content hashes for common files
  const commonFiles = webFiles.filter((f) => mobileFiles.includes(f));
  const contentMismatches = [];

  for (const filename of commonFiles) {
    const webHash = getFileSha256(path.join(webDir, filename));
    const mobileHash = getFileSha256(path.join(mobileDir, filename));

    if (webHash !== mobileHash) {
      contentMismatches.push(filename);
      errors.push(`Content mismatch in "${filename}": Web SHA-256 (${webHash}) != Mobile SHA-256 (${mobileHash})`);
    }
  }

  const passed = errors.length === 0;

  return {
    passed,
    webCount: webFiles.length,
    mobileCount: mobileFiles.length,
    commonCount: commonFiles.length,
    filenameParity: missingInMobile.length === 0 && missingInWeb.length === 0,
    orderParity: webFiles.join(",") === mobileFiles.join(","),
    contentParity: contentMismatches.length === 0,
    errors,
    warnings,
  };
}

// If executed directly from CLI
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  console.log("\n============================================================");
  console.log("SUPABASE MIGRATION SYNC CHECK");
  console.log("============================================================");

  const result = verifySupabaseSync();

  console.log(`Web migrations:    ${result.webCount}`);
  console.log(`Mobile migrations: ${result.mobileCount}`);
  console.log(`Filename parity:   ${result.filenameParity ? "PASS" : "FAIL"}`);
  console.log(`Ordering parity:   ${result.orderParity ? "PASS" : "FAIL"}`);
  console.log(`Content parity:    ${result.contentParity ? "PASS" : "FAIL"}`);
  console.log("------------------------------------------------------------");

  if (result.passed) {
    console.log("Overall Status:    🟢 PASS (Web and Mobile migrations are perfectly synchronized)\n");
    process.exit(0);
  } else {
    console.error("Overall Status:    🔴 FAIL (Migration drift detected!)");
    console.error("\nDetailed Errors:");
    result.errors.forEach((err, idx) => {
      console.error(`  ${idx + 1}. ${err}`);
    });
    console.error("\nRun sync reconciliation or copy updated migrations across both projects.\n");
    process.exit(1);
  }
}
