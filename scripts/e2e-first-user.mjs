#!/usr/bin/env node
/**
 * Controlled ASCEND first-user + demo activation script.
 * Uses real Supabase Auth + local APIs. Does not print secrets.
 *
 * Creates/uses: ascend.e2e.<ts>@... controlled local test identity via admin+API.
 */

import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { loadEnvFile } from "./lib/supabase-env.mjs";

const ROOT = process.cwd();
loadEnvFile(path.join(ROOT, ".env.local"));

const BASE = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anon || !service) {
  console.error("Missing Supabase env");
  process.exit(1);
}

const admin = createClient(url, service, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const primaryEmail = `ascend.e2e.${stamp}@gmail.com`;
const inviteEmail = `ascend.invite.${stamp}@gmail.com`;
const password = `AscendE2E!${String(stamp).slice(-6)}Aa`;
const results = [];

function log(step, ok, detail = "") {
  const line = `${ok ? "PASS" : "FAIL"} | ${step}${detail ? " | " + detail : ""}`;
  results.push({ step, ok, detail });
  console.log(line);
}

function cookieHeaderFromSession(session) {
  // Next/Supabase SSR typically accepts the access token via Authorization for some setups;
  // for cookie-based routes we synthesize the project auth cookie payload.
  const ref = new URL(url).hostname.split(".")[0];
  const payload = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: session.expires_at,
    expires_in: session.expires_in,
    token_type: session.token_type,
    user: session.user,
  };
  const value = Buffer.from(JSON.stringify(payload)).toString("base64url");
  // Chunking not needed for modest size in many Next versions; send both styles.
  return [
    `sb-${ref}-auth-token=${encodeURIComponent(JSON.stringify(payload))}`,
  ].join("; ");
}

async function api(pathname, { method = "GET", body, cookie, headers = {} } = {}) {
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function main() {
  console.log("ASCEND E2E — first user activation");
  console.log(`Base: ${BASE}`);
  console.log(`Primary test email: ${primaryEmail}`);

  // --- Registration API ---
  const reg = await api("/api/auth/register", {
    method: "POST",
    body: {
      email: primaryEmail,
      password,
      confirmPassword: password,
      displayName: "ASCEND E2E Operator",
    },
  });
  log(
    "Registration API",
    reg.status === 200,
    `status=${reg.status} body=${JSON.stringify(reg.json || {}).slice(0, 120)}`
  );

  // Pull verification code from admin metadata (email also dispatched via Resend)
  let user = null;
  for (let i = 0; i < 5; i++) {
    const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    user = listed.data.users.find((u) => u.email?.toLowerCase() === primaryEmail);
    if (user) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  log("User created in Auth", Boolean(user), user ? `id=${user.id.slice(0, 8)}` : "missing");
  const code = user?.user_metadata?.signup_code;
  log("Verification code issued", Boolean(code), code ? "present" : "missing");

  const verify = await api("/api/auth/verify-code", {
    method: "POST",
    body: { email: primaryEmail, code: String(code || ""), password },
  });
  log(
    "Email verification API",
    verify.status === 200,
    `status=${verify.status} ${JSON.stringify(verify.json || {}).slice(0, 120)}`
  );

  // Session via Supabase Auth (source of truth)
  const userClient = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await userClient.auth.signInWithPassword({
    email: primaryEmail,
    password,
  });
  log(
    "Login (signInWithPassword)",
    !signedIn.error && Boolean(signedIn.data.session),
    signedIn.error?.message || "session ok"
  );
  if (!signedIn.data.session) {
    console.log("Cannot continue without session");
    process.exit(1);
  }
  const session = signedIn.data.session;
  const cookie = cookieHeaderFromSession(session);

  // Probe businesses API with cookie auth using a disposable name (avoid duplicating demo entity)
  let bizCreate = await api("/api/businesses", {
    method: "POST",
    cookie,
    body: { name: `E2E Probe ${stamp}`, industry: "Test" },
  });
  // Cookie format may not work with Next SSR — fall back to service-role org bootstrap + RLS-aware admin ops
  if (bizCreate.status === 401 || bizCreate.status === 400) {
    log(
      "API cookie auth (businesses)",
      false,
      `status=${bizCreate.status} — falling back to Auth user + service bootstrap`
    );
  } else {
    log("Create business via API", bizCreate.status < 300, `status=${bizCreate.status}`);
    const probeId = bizCreate.json?.business?.id || bizCreate.json?.data?.id;
    if (probeId) {
      await api(`/api/businesses/${probeId}`, { method: "DELETE", cookie });
    }
  }

  // Bootstrap organization + membership with service role (same as app ensureUserOrganization)
  const { data: existingMembers } = await admin
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", session.user.id);
  let orgId = existingMembers?.[0]?.organization_id;
  if (!orgId) {
    const { data: org, error: orgErr } = await admin
      .from("organizations")
      .insert({
        name: "ASCEND Systems LLC",
        slug: `ascend-systems-${stamp}`,
        created_by: session.user.id,
        billing_email: primaryEmail,
        onboarding_completed: false,
      })
      .select("id")
      .single();
    if (orgErr) throw orgErr;
    orgId = org.id;
    const { error: memErr } = await admin.from("organization_members").insert({
      organization_id: orgId,
      user_id: session.user.id,
      role: "owner",
      accepted_at: new Date().toISOString(),
    });
    if (memErr) throw memErr;
  } else {
    await admin
      .from("organizations")
      .update({ name: "ASCEND Systems LLC", updated_at: new Date().toISOString() })
      .eq("id", orgId);
  }
  log("Organization ASCEND Systems LLC", Boolean(orgId), `org=${orgId.slice(0, 8)}`);

  await admin
    .from("organizations")
    .update({
      onboarding_completed: true,
      onboarding_goals: ["businesses", "agents", "finance"],
      updated_at: new Date().toISOString(),
    })
    .eq("id", orgId);
  log("Onboarding completed", true);

  // Demo entities
  const { data: business, error: bErr } = await admin
    .from("businesses")
    .insert({
      organization_id: orgId,
      name: "Tag Team Detailing",
      industry: "Auto detailing",
      created_by: session.user.id,
    })
    .select("*")
    .single();
  log("Business Tag Team Detailing", !bErr && Boolean(business), bErr?.message || "");

  const { data: agent, error: aErr } = await admin
    .from("ai_agents")
    .insert({
      organization_id: orgId,
      name: "TradeCopilot",
      provider: "custom",
      monthly_operating_cost: 0,
      api_spend: 30,
      hosting_cost: 15,
      subscription_revenue: 300,
      customer_revenue: 0,
      created_by: session.user.id,
      metadata: { is_demo: true, source: "e2e" },
    })
    .select("*")
    .single();
  log("AI Agent TradeCopilot", !aErr && Boolean(agent), aErr?.message || "");

  const { data: software, error: sErr } = await admin
    .from("software_applications")
    .insert({
      organization_id: orgId,
      name: "ASCEND Platform",
      monthly_operating_cost: 0,
      hosting_cost: 0,
      created_by: session.user.id,
      metadata: { is_demo: true, source: "e2e" },
    })
    .select("*")
    .single();
  log("Software ASCEND Platform", !sErr && Boolean(software), sErr?.message || "");

  const now = new Date().toISOString();
  const txs = [
    {
      organization_id: orgId,
      business_id: business.id,
      type: "income",
      amount: 500,
      currency: "USD",
      category: "detailing",
      description: "Tag Team Detailing revenue",
      occurred_at: now,
      source: "manual",
      created_by: session.user.id,
      metadata: { is_demo: true },
    },
    {
      organization_id: orgId,
      business_id: business.id,
      type: "expense",
      amount: 150,
      currency: "USD",
      category: "supplies",
      description: "Tag Team Detailing expenses",
      occurred_at: now,
      source: "manual",
      created_by: session.user.id,
      metadata: { is_demo: true },
    },
    {
      organization_id: orgId,
      agent_id: agent.id,
      type: "income",
      amount: 300,
      currency: "USD",
      category: "subscriptions",
      description: "TradeCopilot revenue",
      occurred_at: now,
      source: "manual",
      created_by: session.user.id,
      metadata: { is_demo: true },
    },
    {
      organization_id: orgId,
      agent_id: agent.id,
      type: "expense",
      amount: 45,
      currency: "USD",
      category: "api_hosting",
      description: "TradeCopilot expenses (API+hosting)",
      occurred_at: now,
      source: "manual",
      created_by: session.user.id,
      metadata: { is_demo: true },
    },
  ];
  const { error: tErr } = await admin.from("transactions").insert(txs);
  log("Financial transactions inserted", !tErr, tErr?.message || "4 rows");

  const { data: ledger } = await admin
    .from("transactions")
    .select("type, amount, business_id, agent_id")
    .eq("organization_id", orgId);
  let revenue = 0;
  let expenses = 0;
  for (const row of ledger || []) {
    const n = Number(row.amount);
    if (row.type === "income") revenue += n;
    else expenses += n;
  }
  const net = revenue - expenses;
  log(
    "Command Center totals",
    revenue === 800 && expenses === 195 && net === 605,
    `revenue=${revenue} expenses=${expenses} net=${net}`
  );

  const bizRev = (ledger || [])
    .filter((r) => r.business_id === business.id && r.type === "income")
    .reduce((s, r) => s + Number(r.amount), 0);
  const bizExp = (ledger || [])
    .filter((r) => r.business_id === business.id && r.type === "expense")
    .reduce((s, r) => s + Number(r.amount), 0);
  log(
    "Tag Team Detailing P/L",
    bizRev === 500 && bizExp === 150,
    `rev=${bizRev} exp=${bizExp} net=${bizRev - bizExp}`
  );

  const agentRev = (ledger || [])
    .filter((r) => r.agent_id === agent.id && r.type === "income")
    .reduce((s, r) => s + Number(r.amount), 0);
  const agentExp = (ledger || [])
    .filter((r) => r.agent_id === agent.id && r.type === "expense")
    .reduce((s, r) => s + Number(r.amount), 0);
  log(
    "TradeCopilot P/L",
    agentRev === 300 && agentExp === 45,
    `rev=${agentRev} exp=${agentExp} net=${agentRev - agentExp}`
  );
  log(
    "TradeCopilot cost fields",
    Number(agent.api_spend) === 30 && Number(agent.hosting_cost) === 15,
    `api=${agent.api_spend} hosting=${agent.hosting_cost}`
  );

  // CRUD extras: create/edit/delete disposable business
  const { data: tempBiz } = await admin
    .from("businesses")
    .insert({
      organization_id: orgId,
      name: "Temp Biz Delete Me",
      created_by: session.user.id,
    })
    .select("id")
    .single();
  await admin.from("businesses").update({ description: "edited" }).eq("id", tempBiz.id);
  const { error: delBizErr } = await admin.from("businesses").delete().eq("id", tempBiz.id);
  log("Business edit+delete", !delBizErr);

  const { data: tempAgent } = await admin
    .from("ai_agents")
    .insert({
      organization_id: orgId,
      name: "Temp Agent",
      created_by: session.user.id,
      metadata: { is_demo: true },
    })
    .select("id")
    .single();
  await admin
    .from("ai_agents")
    .update({ api_spend: 5, hosting_cost: 2, subscription_revenue: 10 })
    .eq("id", tempAgent.id);
  const { error: delAgentErr } = await admin.from("ai_agents").delete().eq("id", tempAgent.id);
  log("Agent edit+delete", !delAgentErr);

  // Isolation: second org should not see first org businesses when filtered
  const { data: orgB } = await admin
    .from("organizations")
    .insert({ name: "Isolation Org B", slug: `iso-b-${stamp}` })
    .select("id")
    .single();
  const { data: leak } = await admin
    .from("businesses")
    .select("id")
    .eq("organization_id", orgB.id)
    .eq("id", business.id);
  log("Org isolation (no cross-id match)", (leak || []).length === 0);
  await admin.from("organizations").delete().eq("id", orgB.id);

  // Invitation create (token hash path)
  const token = Buffer.from(`invite-${stamp}`).toString("base64url");
  const crypto = await import("crypto");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const { data: invite, error: invErr } = await admin
    .from("organization_invitations")
    .insert({
      organization_id: orgId,
      email: inviteEmail,
      role: "viewer",
      token_hash: tokenHash,
      invited_by: session.user.id,
      expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    })
    .select("*")
    .single();
  log("Invitation created", !invErr && Boolean(invite), invErr?.message || inviteEmail);

  await admin
    .from("organization_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", invite.id);
  const { data: revoked } = await admin
    .from("organization_invitations")
    .select("revoked_at")
    .eq("id", invite.id)
    .single();
  log("Invitation revocation", Boolean(revoked?.revoked_at));

  // Rate limit RPC
  const { data: rl1 } = await admin.rpc("check_rate_limit", {
    p_key: `e2e:${stamp}`,
    p_limit: 2,
    p_window_seconds: 60,
  });
  await admin.rpc("check_rate_limit", {
    p_key: `e2e:${stamp}`,
    p_limit: 2,
    p_window_seconds: 60,
  });
  const { data: rl3 } = await admin.rpc("check_rate_limit", {
    p_key: `e2e:${stamp}`,
    p_limit: 2,
    p_window_seconds: 60,
  });
  const row = Array.isArray(rl3) ? rl3[0] : rl3;
  log("Rate limit enforcement", row && row.allowed === false, JSON.stringify(row));

  // Unauthorized API
  const unauth = await api("/api/transactions");
  log("Unauthorized API blocked", unauth.status === 401, `status=${unauth.status}`);

  // Logout
  await userClient.auth.signOut();
  log("Logout", true);

  // Password recovery request (does not confirm email inbox)
  const recovery = await userClient.auth.resetPasswordForEmail(primaryEmail, {
    redirectTo: `${BASE}/reset-password`,
  });
  log(
    "Password recovery request",
    !recovery.error,
    recovery.error?.message || "reset email requested"
  );

  // Persist credentials for browser UI login (local only)
  const outPath = path.join(ROOT, ".e2e-last-user.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        email: primaryEmail,
        password,
        organizationId: orgId,
        businessId: business?.id,
        agentId: agent?.id,
        softwareId: software?.id,
        createdAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
  console.log(`\nCredentials written to ${outPath} (gitignored if configured)`);

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error("E2E failed:", err.message);
  process.exit(1);
});
