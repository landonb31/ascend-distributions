#!/usr/bin/env node
/**
 * Non-destructive Supabase connection gate for ASCEND.
 * Does NOT apply migrations. Does NOT print secrets.
 *
 * Usage: npm run setup:check-supabase
 */

import path from "path";
import {
  assertSameProjectOrThrow,
  inspectSupabaseConnection,
  loadEnvFile,
} from "./lib/supabase-env.mjs";

const ROOT = process.cwd();
loadEnvFile(path.join(ROOT, ".env.local"));

function line(label, value) {
  console.log(`${label.padEnd(28)} ${value}`);
}

async function main() {
  console.log("ASCEND — Supabase connection check\n");

  const report = await inspectSupabaseConnection();

  line("API URL configured", report.apiUrlSet ? "yes" : "NO");
  line("Anon key configured", report.anonKeySet ? "yes" : "NO");
  line("Service role configured", report.serviceKeySet ? "yes" : "NO");
  line(
    "Database URL configured",
    report.databaseUrlSet
      ? `yes (${report.databaseSource})`
      : "NO (set DATABASE_URL or SUPABASE_DB_URL)"
  );
  line("API project ref", report.apiRef || "(unparseable / missing)");
  line("Service JWT project ref", report.jwtRef || "(unparseable / missing)");
  line("Database project ref", report.dbRef || "(unknown until DATABASE_URL set)");
  line(
    "Project refs agree",
    report.refsAgree === null ? "n/a" : report.refsAgree ? "yes" : "NO"
  );
  line("DNS resolves", report.dnsOk ? "yes" : `NO (${report.dnsError || "unknown"})`);
  line(
    "Auth health HTTP",
    report.httpOk
      ? `ok (${report.httpStatus})`
      : report.httpStatus
        ? `failed (${report.httpStatus})`
        : `failed (${report.httpError || "skipped"})`
  );
  line("Ready for migrations", report.readyForMigrations ? "YES" : "NO");

  try {
    assertSameProjectOrThrow(report);
  } catch (error) {
    console.error(`\nProject mismatch: ${error.message}`);
    process.exit(1);
  }

  if (!report.readyForMigrations) {
    console.log("\nNext steps:");
    if (!report.dnsOk) {
      console.log(
        "1. Restore or recreate the Supabase project (or update NEXT_PUBLIC_SUPABASE_URL to a live project ref)."
      );
      console.log(
        "2. Replace NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY from that project's API settings."
      );
    }
    if (!report.databaseUrlSet) {
      console.log(
        "3. Set DATABASE_URL from Dashboard → Project Settings → Database → Connection string (URI)."
      );
      console.log(
        "   SUPABASE_DB_URL is accepted as a fallback if DATABASE_URL is unset."
      );
    }
    console.log(
      "4. Re-run: npm run setup:check-supabase"
    );
    console.log(
      "5. Only after this reports Ready for migrations: YES, confirm before applying 006/007."
    );
    process.exit(2);
  }

  console.log("\nConnection looks valid. Migrations are prepared but NOT applied.");
  console.log("Await explicit confirmation before:");
  console.log("  npm run setup:migration -- 006_ascend_platform.sql");
  console.log("  npm run setup:migration -- 007_security_invites_ratelimit.sql");
}

main().catch((error) => {
  console.error("Check failed:", error.message);
  process.exit(1);
});
