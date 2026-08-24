/**
 * ============================================================
 * DATABASE SCHEMA DRIFT & SYNC TEST SUITE
 * ============================================================
 * Tests the verification engine across 5 distinct drift scenarios:
 *
 * Case 1: Web and Mobile migrations identical -> PASS
 * Case 2: Missing mobile migration -> FAIL
 * Case 3: Missing web migration -> FAIL
 * Case 4: Same filename but changed SQL -> FAIL
 * Case 5: Migration ordering differs -> FAIL
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert";
import { verifySupabaseSync } from "../../tools/verify-supabase-sync.mjs";

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ledgerly-test-${prefix}-`));
}

function cleanupDir(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {}
}

console.log("\n============================================================");
console.log("RUNNING DATABASE SCHEMA DRIFT & PARITY TEST SUITE");
console.log("============================================================\n");

let passedCount = 0;
let totalCount = 0;

function runTest(testName, fn) {
  totalCount++;
  try {
    fn();
    console.log(`  ✅ [PASS] ${testName}`);
    passedCount++;
  } catch (err) {
    console.error(`  ❌ [FAIL] ${testName}`);
    console.error(`     Error: ${err.message}`);
  }
}

// ----------------------------------------------------------------------
// Real Repository Check
// ----------------------------------------------------------------------
runTest("Scenario 1: Actual Web & Mobile migrations directory parity", () => {
  const result = verifySupabaseSync();
  assert.strictEqual(result.passed, true, "Real repository migrations must pass sync verification");
  assert.strictEqual(result.webCount >= 12, true, "Web must have at least 12 migrations");
  assert.strictEqual(result.mobileCount, result.webCount, "Mobile and Web migration counts must match");
  assert.strictEqual(result.filenameParity, true, "Filename parity must be true");
  assert.strictEqual(result.orderParity, true, "Order parity must be true");
  assert.strictEqual(result.contentParity, true, "Content parity must be true");
});

// ----------------------------------------------------------------------
// Mock Scenarios for Drift Engine
// ----------------------------------------------------------------------
const mockBase = createTempDir("suite");
const mockWeb = path.join(mockBase, "web");
const mockMobile = path.join(mockBase, "mobile");

fs.mkdirSync(mockWeb, { recursive: true });
fs.mkdirSync(mockMobile, { recursive: true });

try {
  // Scenario 2: Identical synthetic migrations -> PASS
  runTest("Scenario 2: Synthetic identical migrations -> PASS", () => {
    fs.writeFileSync(path.join(mockWeb, "20260101000000_init.sql"), "CREATE TABLE t1 (id uuid primary key);");
    fs.writeFileSync(path.join(mockWeb, "20260102000000_add_col.sql"), "ALTER TABLE t1 ADD COLUMN name text;");

    fs.writeFileSync(path.join(mockMobile, "20260101000000_init.sql"), "CREATE TABLE t1 (id uuid primary key);");
    fs.writeFileSync(path.join(mockMobile, "20260102000000_add_col.sql"), "ALTER TABLE t1 ADD COLUMN name text;");

    const result = verifySupabaseSync({ webDir: mockWeb, mobileDir: mockMobile });
    assert.strictEqual(result.passed, true, "Identical migrations must pass");
  });

  // Scenario 3: Missing mobile migration -> FAIL
  runTest("Scenario 3: Missing mobile migration -> FAIL", () => {
    fs.writeFileSync(path.join(mockWeb, "20260103000000_web_only.sql"), "CREATE TABLE web_only (id int);");

    const result = verifySupabaseSync({ webDir: mockWeb, mobileDir: mockMobile });
    assert.strictEqual(result.passed, false, "Must fail when mobile is missing a migration");
    assert.strictEqual(result.errors.some((e) => e.includes("Missing migrations in mobile")), true);

    fs.unlinkSync(path.join(mockWeb, "20260103000000_web_only.sql"));
  });

  // Scenario 4: Missing web migration -> FAIL
  runTest("Scenario 4: Missing web migration -> FAIL", () => {
    fs.writeFileSync(path.join(mockMobile, "20260103000000_mobile_only.sql"), "CREATE TABLE mobile_only (id int);");

    const result = verifySupabaseSync({ webDir: mockWeb, mobileDir: mockMobile });
    assert.strictEqual(result.passed, false, "Must fail when web is missing a migration");
    assert.strictEqual(result.errors.some((e) => e.includes("Missing migrations in web")), true);

    fs.unlinkSync(path.join(mockMobile, "20260103000000_mobile_only.sql"));
  });

  // Scenario 5: Same filename but modified SQL content -> FAIL
  runTest("Scenario 5: Same filename but modified SQL content -> FAIL", () => {
    fs.writeFileSync(path.join(mockWeb, "20260102000000_add_col.sql"), "ALTER TABLE t1 ADD COLUMN name text; -- WEB VERSION");

    const result = verifySupabaseSync({ webDir: mockWeb, mobileDir: mockMobile });
    assert.strictEqual(result.passed, false, "Must fail when SQL content differs");
    assert.strictEqual(result.contentParity, false, "Content parity must be false");
    assert.strictEqual(result.errors.some((e) => e.includes("Content mismatch")), true);

    // Reset back
    fs.writeFileSync(path.join(mockWeb, "20260102000000_add_col.sql"), "ALTER TABLE t1 ADD COLUMN name text;");
  });

  // Scenario 6: Ordering and naming mismatch -> FAIL
  runTest("Scenario 6: Timestamp/Ordering mismatch -> FAIL", () => {
    fs.unlinkSync(path.join(mockMobile, "20260102000000_add_col.sql"));
    fs.writeFileSync(path.join(mockMobile, "20260101500000_add_col.sql"), "ALTER TABLE t1 ADD COLUMN name text;");

    const result = verifySupabaseSync({ webDir: mockWeb, mobileDir: mockMobile });
    assert.strictEqual(result.passed, false, "Must fail when file timestamps / names differ in order");
  });
} finally {
  cleanupDir(mockBase);
}

console.log("\n------------------------------------------------------------");
console.log(`Results: ${passedCount}/${totalCount} tests passed`);
console.log("------------------------------------------------------------\n");

if (passedCount !== totalCount) {
  process.exit(1);
} else {
  process.exit(0);
}
