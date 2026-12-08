#!/usr/bin/env node
/**
 * Apply all SQL migrations in order.
 * Prefer `npm run setup:migration -- <file>` for controlled ASCEND activation.
 * Refuses to run unless the connection gate passes.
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

  const connectionString = getDatabaseConnectionString();
  if (!connectionString) {
    console.error("Missing DATABASE_URL or SUPABASE_DB_URL in .env.local");
    console.error(
      "Get it from Supabase Dashboard → Project Settings → Database → Connection string (URI)"
    );
    process.exit(1);
  }

  const report = await inspectSupabaseConnection();
  try {
    assertSameProjectOrThrow(report);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  if (!report.readyForMigrations) {
    console.error("Connection gate failed. Run: npm run setup:check-supabase");
    process.exit(1);
  }

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  console.log(`Target project ref: ${report.apiRef}`);
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      console.log(`Running ${file}...`);
      await client.query(sql);
      console.log(`Done ${file}`);
    }

    console.log("\nAll migrations applied successfully.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error.message);
  process.exit(1);
});
