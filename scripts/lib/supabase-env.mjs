/**
 * Shared helpers for Supabase env inspection / project-ref validation.
 * Never logs secret values.
 */

import fs from "fs";
import dns from "dns/promises";

export function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

export function projectRefFromApiUrl(url) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    const match = host.match(/^([a-z0-9]+)\.supabase\.co$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function projectRefFromDatabaseUrl(connectionString) {
  if (!connectionString) return null;
  try {
    const normalized = connectionString.replace(/^postgresql:/i, "http:");
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();

    // Direct: db.<ref>.supabase.co
    let match = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
    if (match) return match[1];

    // User form used by pooler: postgres.<ref>
    match = (parsed.username || "").match(/^postgres\.([a-z0-9]+)$/i);
    if (match) return match[1];

    // Rare: <ref>.supabase.co
    match = host.match(/^([a-z0-9]+)\.supabase\.co$/);
    if (match) return match[1];

    return null;
  } catch {
    return null;
  }
}

export function projectRefFromServiceRoleJwt(token) {
  if (!token) return null;
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return typeof payload.ref === "string" ? payload.ref : null;
  } catch {
    return null;
  }
}

export function getDatabaseConnectionString() {
  return process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "";
}

export function describeDatabaseSource() {
  if (process.env.DATABASE_URL) return "DATABASE_URL";
  if (process.env.SUPABASE_DB_URL) return "SUPABASE_DB_URL";
  return null;
}

/**
 * Ensures API URL, service-role JWT, and DB URL all point at the same project.
 * Returns a structured report; does not throw.
 */
export async function inspectSupabaseConnection() {
  const apiUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const dbUrl = getDatabaseConnectionString();
  const dbSource = describeDatabaseSource();

  const apiRef = projectRefFromApiUrl(apiUrl);
  const jwtRef = projectRefFromServiceRoleJwt(serviceKey);
  const dbRef = projectRefFromDatabaseUrl(dbUrl);

  let dnsOk = false;
  let dnsError = null;
  if (apiRef) {
    try {
      await dns.lookup(`${apiRef}.supabase.co`);
      dnsOk = true;
    } catch (error) {
      dnsError = error.code || error.message;
    }
  }

  let httpOk = false;
  let httpStatus = null;
  let httpError = null;
  if (apiUrl && anonKey && dnsOk) {
    try {
      const res = await fetch(`${apiUrl}/auth/v1/health`, {
        headers: { apikey: anonKey },
      });
      httpStatus = res.status;
      httpOk = res.ok || res.status === 200;
    } catch (error) {
      httpError = error.message;
    }
  }

  const refs = [apiRef, jwtRef, dbRef].filter(Boolean);
  const refsAgree =
    refs.length === 0 ? false : refs.every((ref) => ref === refs[0]);

  const readyForMigrations =
    Boolean(apiUrl && anonKey && serviceKey && dbUrl && apiRef && dnsOk && httpOk) &&
    (!dbRef || dbRef === apiRef) &&
    (!jwtRef || jwtRef === apiRef);

  return {
    apiUrlSet: Boolean(apiUrl),
    anonKeySet: Boolean(anonKey),
    serviceKeySet: Boolean(serviceKey),
    databaseUrlSet: Boolean(dbUrl),
    databaseSource: dbSource,
    apiRef,
    jwtRef,
    dbRef,
    refsAgree: refs.length >= 2 ? refsAgree : null,
    dnsOk,
    dnsError,
    httpOk,
    httpStatus,
    httpError,
    readyForMigrations,
  };
}

export function assertSameProjectOrThrow(report) {
  if (!report.apiRef) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL must be https://<project-ref>.supabase.co"
    );
  }
  if (report.jwtRef && report.jwtRef !== report.apiRef) {
    throw new Error(
      `SUPABASE_SERVICE_ROLE_KEY project ref (${report.jwtRef}) does not match NEXT_PUBLIC_SUPABASE_URL (${report.apiRef})`
    );
  }
  if (report.dbRef && report.dbRef !== report.apiRef) {
    throw new Error(
      `Database connection project ref (${report.dbRef}) does not match NEXT_PUBLIC_SUPABASE_URL (${report.apiRef})`
    );
  }
}
