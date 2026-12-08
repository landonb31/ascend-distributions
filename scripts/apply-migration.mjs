#!/usr/bin/env node
/**
 * Apply a single SQL migration file safely.
 * Usage: node scripts/apply-migration.mjs 006_ascend_platform.sql
 *
 * Requires DATABASE_URL or SUPABASE_DB_URL in .env.local
 * Does not drop tables or reset the database.
 * Refuses to run unless Supabase API + DB project refs agree and DNS resolves.
 */

import fs from "fs";
import path from "path";
import pg from "pg";
import {
  assertSameProjectOrThrow,
  getDatabaseConnectionString,
  inspectSupabaseConnection,
  loadEnvFile,
} from "./lib/supabase-env.mjs";

const ROOT = process.cwd();
const ENV_PATH = path.join(ROOT, ".env.local");
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");

async function main() {
  loadEnvFile(ENV_PATH);

  const fileName = process.argv[2] || "006_ascend_platform.sql";
  const connectionString = getDatabaseConnectionString();

  if (!connectionString) {
    console.error("Missing DATABASE_URL (or SUPABASE_DB_URL) in .env.local");
    console.error(
      "Get it from Supabase Dashboard → Project Settings → Database → Connection string (URI)"
    );
    console.error("Use the pooled or direct connection with the database password.");
    process.exit(1);
  }

  const report = await inspectSupabaseConnection();
  try {
    assertSameProjectOrThrow(report);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  if (!report.dnsOk || !report.httpOk) {
    console.error("Supabase project is not reachable. Fix connectivity before migrating.");
    console.error(`DNS ok: ${report.dnsOk}; HTTP ok: ${report.httpOk}`);
    console.error("Run: npm run setup:check-supabase");
    process.exit(1);
  }

  if (!report.readyForMigrations) {
    console.error("Connection gate failed. Run: npm run setup:check-supabase");
    process.exit(1);
  }

  const filePath = path.join(MIGRATIONS_DIR, fileName);
  if (!fs.existsSync(filePath)) {
    console.error(`Migration not found: ${fileName}`);
    process.exit(1);
  }

  console.log(`Target project ref: ${report.apiRef}`);
  console.log(`Applying: ${fileName}`);

  const sql = fs.readFileSync(filePath, "utf8");
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    await client.query(sql);
    console.log("Migration applied successfully.");

    const check = await client.query(
      `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1)
      ORDER BY table_name
    `,
      [
        [
          "organizations",
          "organization_members",
          "businesses",
          "transactions",
          "ai_agents",
          "software_applications",
          "integration_providers",
          "integration_connections",
          "audit_logs",
          "organization_invitations",
          "rate_limit_buckets",
        ],
      ]
    );

    console.log("Verified tables:");
    for (const row of check.rows) console.log(` - ${row.table_name}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error.message);
  process.exit(1);
});
