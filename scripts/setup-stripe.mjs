#!/usr/bin/env node
/**
 * Create ASCEND Standard + Pro products/prices in Stripe.
 *
 * Test mode (required for launch verification):
 *   STRIPE_USE_TEST_MODE=true
 *   STRIPE_SECRET_KEY_TEST=sk_test_...
 *   npm run setup:stripe
 *
 * Writes only *_TEST price env vars when operating in test mode.
 * Never overwrites live STRIPE_SECRET_KEY / live price IDs.
 */
import fs from "fs";
import path from "path";
import Stripe from "stripe";

const ROOT = process.cwd();
const ENV_PATH = path.join(ROOT, ".env.local");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  for (const line of fs.readFileSync(filePath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function upsertEnvValue(filePath, key, value) {
  const line = `${key}=${value}`;
  let contents = "";

  if (fs.existsSync(filePath)) {
    contents = fs.readFileSync(filePath, "utf8");
    const pattern = new RegExp(`^${key}=.*$`, "m");
    if (pattern.test(contents)) {
      contents = contents.replace(pattern, line);
    } else {
      contents = `${contents.trimEnd()}\n${line}\n`;
    }
  } else {
    contents = `${line}\n`;
  }

  fs.writeFileSync(filePath, contents.endsWith("\n") ? contents : `${contents}\n`);
}

function truthy(value) {
  return ["1", "true", "yes", "on"].includes((value || "").toLowerCase());
}

const PLAN_DEFINITIONS = [
  {
    key: "standard",
    name: "ASCEND — Standard",
    description: "Expanded integrations, AI agent tracking, and financial analytics.",
    monthlyAmount: 500,
    yearlyAmount: 2000,
    monthlyLookup: "ascend_standard_monthly",
    yearlyLookup: "ascend_standard_yearly",
    envMonthly: "STRIPE_PRICE_STANDARD_MONTHLY",
    envYearly: "STRIPE_PRICE_STANDARD_YEARLY",
  },
  {
    key: "pro",
    name: "ASCEND — Pro",
    description: "Team collaboration, advanced permissions, and organization-wide analytics.",
    monthlyAmount: 1000,
    yearlyAmount: 7000,
    monthlyLookup: "ascend_pro_monthly",
    yearlyLookup: "ascend_pro_yearly",
    envMonthly: "STRIPE_PRICE_PRO_MONTHLY",
    envYearly: "STRIPE_PRICE_PRO_YEARLY",
  },
];

async function findOrCreateProduct(stripe, definition) {
  const existing = await stripe.products.search({
    query: `metadata['ascend_plan']:'${definition.key}'`,
    limit: 1,
  });

  if (existing.data[0]) {
    return existing.data[0];
  }

  return stripe.products.create({
    name: definition.name,
    description: definition.description,
    metadata: {
      ascend_plan: definition.key,
      app: "ascend",
      company: "ASCEND Systems LLC",
    },
  });
}

async function findOrCreatePrice(stripe, productId, amount, interval, lookupKey) {
  const existing = await stripe.prices.list({
    product: productId,
    active: true,
    limit: 100,
  });

  const match = existing.data.find(
    (price) =>
      price.lookup_key === lookupKey ||
      (price.recurring?.interval === interval &&
        price.unit_amount === amount &&
        price.currency === "usd")
  );

  if (match) {
    if (!match.lookup_key) {
      return stripe.prices.update(match.id, { lookup_key: lookupKey });
    }
    return match;
  }

  return stripe.prices.create({
    product: productId,
    currency: "usd",
    unit_amount: amount,
    lookup_key: lookupKey,
    recurring: { interval, interval_count: 1 },
    metadata: {
      app: "ascend",
      lookup_key: lookupKey,
    },
  });
}

async function main() {
  loadEnvFile(ENV_PATH);

  const testMode = truthy(process.env.STRIPE_USE_TEST_MODE);
  const testSecret = process.env.STRIPE_SECRET_KEY_TEST || "";
  const liveSecret = process.env.STRIPE_SECRET_KEY || "";

  let secretKey = null;
  let writeTestEnv = false;

  if (testMode) {
    if (!testSecret.startsWith("sk_test_")) {
      console.error(
        "FAIL | STRIPE_USE_TEST_MODE=true requires STRIPE_SECRET_KEY_TEST=sk_test_..."
      );
      console.error("       Live STRIPE_SECRET_KEY is intentionally unused.");
      process.exit(1);
    }
    secretKey = testSecret;
    writeTestEnv = true;
  } else if (testSecret.startsWith("sk_test_") && !liveSecret) {
    secretKey = testSecret;
    writeTestEnv = true;
  } else if (liveSecret.startsWith("sk_live_")) {
    console.error(
      "REFUSED | Refusing to create products with a live secret from this script."
    );
    console.error(
      "         Set STRIPE_USE_TEST_MODE=true and STRIPE_SECRET_KEY_TEST=sk_test_... instead."
    );
    process.exit(1);
  } else if (liveSecret.startsWith("sk_test_")) {
    // Legacy: live-named var holding a test key
    secretKey = liveSecret;
    writeTestEnv = true;
  } else {
    console.error(
      "Missing Stripe test secret. Add STRIPE_SECRET_KEY_TEST=sk_test_... and STRIPE_USE_TEST_MODE=true"
    );
    process.exit(1);
  }

  const stripe = new Stripe(secretKey);
  const envUpdates = {};

  console.log(
    `Setting up ASCEND Stripe products (${writeTestEnv ? "TEST" : "unknown"} mode)...\n`
  );

  for (const definition of PLAN_DEFINITIONS) {
    const product = await findOrCreateProduct(stripe, definition);
    const monthlyPrice = await findOrCreatePrice(
      stripe,
      product.id,
      definition.monthlyAmount,
      "month",
      definition.monthlyLookup
    );
    const yearlyPrice = await findOrCreatePrice(
      stripe,
      product.id,
      definition.yearlyAmount,
      "year",
      definition.yearlyLookup
    );

    const monthlyKey = writeTestEnv
      ? `${definition.envMonthly}_TEST`
      : definition.envMonthly;
    const yearlyKey = writeTestEnv
      ? `${definition.envYearly}_TEST`
      : definition.envYearly;

    envUpdates[monthlyKey] = monthlyPrice.id;
    envUpdates[yearlyKey] = yearlyPrice.id;

    console.log(`${definition.name}`);
    console.log(`  Product: ${product.id}`);
    console.log(`  Monthly: ${monthlyPrice.id} ($${definition.monthlyAmount / 100}/mo)`);
    console.log(`  Yearly:  ${yearlyPrice.id} ($${definition.yearlyAmount / 100}/yr)\n`);
  }

  if (writeTestEnv) {
    upsertEnvValue(ENV_PATH, "STRIPE_USE_TEST_MODE", "true");
  }

  for (const [key, value] of Object.entries(envUpdates)) {
    upsertEnvValue(ENV_PATH, key, value);
  }

  console.log("Updated .env.local with Stripe TEST price IDs (live price keys untouched).");
  console.log("\nNext steps:");
  console.log("1. Ensure NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST=pk_test_... in .env.local");
  console.log("2. Stripe Dashboard (Test mode) → Developers → Webhooks → Add endpoint");
  console.log("   Local: use Stripe CLI `stripe listen --forward-to localhost:3000/api/stripe/webhook`");
  console.log("   Or tunnel URL → /api/stripe/webhook");
  console.log("3. Events: checkout.session.completed, invoice.paid, invoice.payment_failed,");
  console.log("   customer.subscription.updated, customer.subscription.deleted");
  console.log("4. Copy signing secret → STRIPE_WEBHOOK_SECRET_TEST");
  console.log("5. Enable Customer Portal (Test mode) → Settings → Billing → Customer portal");
  console.log("6. Restart `npm run dev` and open GET /api/stripe/status (authenticated)");
}

main().catch((error) => {
  console.error("Stripe setup failed:", error.message);
  process.exit(1);
});
