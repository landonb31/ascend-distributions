#!/usr/bin/env node
/**
 * Seed isolated DEMO records for ASCEND Systems LLC test org.
 * Marks metadata.is_demo = true on all created entities.
 *
 * Requires DATABASE_URL and an existing auth user email:
 *   DEMO_USER_EMAIL=you@example.com node scripts/seed-demo-ascend.mjs
 */

import path from "path";
import pg from "pg";
import {
  assertSameProjectOrThrow,
  getDatabaseConnectionString,
  inspectSupabaseConnection,
  loadEnvFile,
} from "./lib/supabase-env.mjs";

const ROOT = process.cwd();

async function main() {
  loadEnvFile(path.join(ROOT, ".env.local"));
  const connectionString = getDatabaseConnectionString();
  const demoEmail = (process.env.DEMO_USER_EMAIL || "").toLowerCase();

  if (!connectionString) {
    console.error("Missing DATABASE_URL (or SUPABASE_DB_URL)");
    process.exit(1);
  }
  if (!demoEmail) {
    console.error("Set DEMO_USER_EMAIL to an existing ASCEND user email");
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

  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    const userRes = await client.query(
      `SELECT id, email FROM auth.users WHERE lower(email) = $1 LIMIT 1`,
      [demoEmail]
    );
    if (!userRes.rows[0]) {
      throw new Error(`No auth user found for ${demoEmail}`);
    }
    const userId = userRes.rows[0].id;

    // Ensure membership org exists
    let orgId;
    const memberRes = await client.query(
      `SELECT organization_id FROM public.organization_members WHERE user_id = $1 LIMIT 1`,
      [userId]
    );
    if (memberRes.rows[0]) {
      orgId = memberRes.rows[0].organization_id;
      await client.query(
        `UPDATE public.organizations
         SET name = $2, onboarding_completed = true, updated_at = NOW()
         WHERE id = $1`,
        [orgId, "ASCEND Systems LLC (DEMO)"]
      );
    } else {
      const orgInsert = await client.query(
        `INSERT INTO public.organizations (name, slug, created_by, billing_email, onboarding_completed, onboarding_goals)
         VALUES ($1, $2, $3, $4, true, '["demo"]'::jsonb)
         RETURNING id`,
        [
          "ASCEND Systems LLC (DEMO)",
          `ascend-demo-${String(userId).slice(0, 8)}`,
          userId,
          demoEmail,
        ]
      );
      orgId = orgInsert.rows[0].id;
      await client.query(
        `INSERT INTO public.organization_members (organization_id, user_id, role, accepted_at)
         VALUES ($1, $2, 'owner', NOW())`,
        [orgId, userId]
      );
    }

    // Clean previous demo rows for this org
    await client.query(
      `DELETE FROM public.transactions WHERE organization_id = $1 AND metadata->>'is_demo' = 'true'`,
      [orgId]
    );
    await client.query(
      `DELETE FROM public.ai_agents WHERE organization_id = $1 AND metadata->>'is_demo' = 'true'`,
      [orgId]
    );
    await client.query(
      `DELETE FROM public.software_applications WHERE organization_id = $1 AND metadata->>'is_demo' = 'true'`,
      [orgId]
    );
    await client.query(
      `DELETE FROM public.businesses WHERE organization_id = $1 AND name = 'Tag Team Detailing'`,
      [orgId]
    );

    const business = await client.query(
      `INSERT INTO public.businesses (organization_id, name, description, industry, created_by)
       VALUES ($1, 'Tag Team Detailing', 'DEMO business for ASCEND QA', 'Automotive', $2)
       RETURNING id`,
      [orgId, userId]
    );
    const businessId = business.rows[0].id;

    const agent = await client.query(
      `INSERT INTO public.ai_agents (
         organization_id, business_id, name, description, status, provider,
         monthly_operating_cost, api_spend, hosting_cost,
         subscription_revenue, customer_revenue, is_connected, metadata, created_by
       ) VALUES (
         $1, $2, 'TradeCopilot', 'DEMO AI agent for ASCEND QA', 'active', 'OpenAI',
         20, 15, 10,
         200, 100, false, '{"is_demo": true}'::jsonb, $3
       ) RETURNING id`,
      [orgId, businessId, userId]
    );
    const agentId = agent.rows[0].id;

    await client.query(
      `INSERT INTO public.software_applications (
         organization_id, name, description, status,
         monthly_operating_cost, hosting_cost, subscription_revenue, customer_revenue,
         metadata, created_by
       ) VALUES (
         $1, 'ASCEND Platform', 'DEMO software product for ASCEND QA', 'active',
         0, 0, 0, 0,
         '{"is_demo": true}'::jsonb, $2
       )`,
      [orgId, userId]
    );

    const now = new Date().toISOString();
    const txs = [
      {
        type: "income",
        amount: 500,
        category: "Services",
        description: "DEMO Tag Team Detailing revenue",
        business_id: businessId,
        agent_id: null,
      },
      {
        type: "expense",
        amount: 150,
        category: "Supplies",
        description: "DEMO Tag Team Detailing expenses",
        business_id: businessId,
        agent_id: null,
      },
      {
        type: "income",
        amount: 300,
        category: "Subscriptions",
        description: "DEMO TradeCopilot revenue",
        business_id: null,
        agent_id: agentId,
      },
      {
        type: "expense",
        amount: 45,
        category: "API",
        description: "DEMO TradeCopilot expenses",
        business_id: null,
        agent_id: agentId,
      },
    ];

    for (const tx of txs) {
      await client.query(
        `INSERT INTO public.transactions (
           organization_id, business_id, agent_id, type, amount, currency, category,
           description, occurred_at, source, metadata, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, 'USD', $6,
           $7, $8, 'manual', '{"is_demo": true}'::jsonb, $9
         )`,
        [
          orgId,
          tx.business_id,
          tx.agent_id,
          tx.type,
          tx.amount,
          tx.category,
          tx.description,
          now,
          userId,
        ]
      );
    }

    const summary = await client.query(
      `SELECT
         COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0) AS revenue,
         COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) AS expenses
       FROM public.transactions
       WHERE organization_id = $1 AND metadata->>'is_demo' = 'true'`,
      [orgId]
    );

    const revenue = Number(summary.rows[0].revenue);
    const expenses = Number(summary.rows[0].expenses);
    console.log("Demo seed complete");
    console.log(`Organization: ASCEND Systems LLC (DEMO) [${orgId}]`);
    console.log(`Revenue: $${revenue}`);
    console.log(`Expenses: $${expenses}`);
    console.log(`Net profit: $${revenue - expenses}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error.message);
  process.exit(1);
});
