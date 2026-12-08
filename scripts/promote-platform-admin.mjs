#!/usr/bin/env node
/**
 * Secure platform admin promotion for ASCEND Systems LLC.
 *
 * Never callable from the frontend. Requires:
 *   ASCEND_PLATFORM_ADMIN_EMAIL  — exact allowlisted operator email
 *   ASCEND_ADMIN_BOOTSTRAP_SECRET — shared secret (min 24 chars)
 *   DATABASE_URL — for SECURITY DEFINER promote_platform_admin()
 *
 * Usage:
 *   npm run setup:promote-admin -- --email you@company.com --secret "$ASCEND_ADMIN_BOOTSTRAP_SECRET"
 */
import fs from "fs";
import path from "path";
import { createHash, timingSafeEqual } from "crypto";
import { Client } from "pg";
import { loadEnvFile } from "./lib/supabase-env.mjs";

const ROOT = process.cwd();
loadEnvFile(path.join(ROOT, ".env.local"));

function arg(name) {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return null;
  return process.argv[idx + 1] || null;
}

function hash(value) {
  return createHash("sha256").update(value).digest();
}

function secretsEqual(a, b) {
  const ha = hash(a);
  const hb = hash(b);
  return ha.length === hb.length && timingSafeEqual(ha, hb);
}

const allowlisted = (process.env.ASCEND_PLATFORM_ADMIN_EMAIL || "").trim().toLowerCase();
const bootstrap = process.env.ASCEND_ADMIN_BOOTSTRAP_SECRET || "";
const emailArg = (arg("--email") || "").trim().toLowerCase();
const secretArg = arg("--secret") || "";
const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;

if (!allowlisted) {
  console.error("FAIL | ASCEND_PLATFORM_ADMIN_EMAIL is not set in .env.local");
  process.exit(1);
}
if (!bootstrap || bootstrap.length < 24) {
  console.error("FAIL | ASCEND_ADMIN_BOOTSTRAP_SECRET must be set (min 24 characters)");
  process.exit(1);
}
if (!emailArg || !secretArg) {
  console.error(
    "FAIL | Usage: npm run setup:promote-admin -- --email <email> --secret <bootstrap-secret>"
  );
  process.exit(1);
}
if (emailArg !== allowlisted) {
  console.error("FAIL | Email is not the allowlisted ASCEND_PLATFORM_ADMIN_EMAIL");
  process.exit(1);
}
if (!secretsEqual(secretArg, bootstrap)) {
  console.error("FAIL | Bootstrap secret mismatch");
  process.exit(1);
}
if (!databaseUrl) {
  console.error("FAIL | DATABASE_URL is required for secure admin promotion");
  process.exit(1);
}

const client = new Client({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  const { rows } = await client.query(
    `select * from public.promote_platform_admin($1, $2, $3)`,
    [
      emailArg,
      "scripts/promote-platform-admin.mjs",
      "Controlled ASCEND Systems LLC launch bootstrap",
    ]
  );
  const row = rows[0];
  console.log(
    "PASS |",
    row?.promoted ? "promoted" : "already_admin",
    "| email=",
    row?.email,
    "| role=",
    row?.role
  );
} catch (error) {
  console.error("FAIL |", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
