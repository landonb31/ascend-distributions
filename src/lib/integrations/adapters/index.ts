import type { IntegrationAdapter } from "../types";
import { stripeAdapter } from "./stripe";
import { paypalAdapter } from "./paypal";
import { plaidAdapter } from "./plaid";
import { quickbooksAdapter } from "./quickbooks";
import { shopifyAdapter } from "./shopify";
import { woocommerceAdapter } from "./woocommerce";
import { githubAdapter } from "./github";
import { vercelAdapter } from "./vercel";
import { supabaseAdapter } from "./supabase";
import { openaiAdapter } from "./openai";
import { anthropicAdapter } from "./anthropic";
import { googleWorkspaceAdapter } from "./google-workspace";
import { notionAdapter } from "./notion";

export const ADAPTERS: IntegrationAdapter[] = [
  stripeAdapter,
  paypalAdapter,
  plaidAdapter,
  quickbooksAdapter,
  shopifyAdapter,
  woocommerceAdapter,
  githubAdapter,
  vercelAdapter,
  supabaseAdapter,
  openaiAdapter,
  anthropicAdapter,
  googleWorkspaceAdapter,
  notionAdapter,
];

export const ADAPTER_BY_ID: Record<string, IntegrationAdapter> = Object.fromEntries(
  ADAPTERS.map((adapter) => [adapter.providerId, adapter])
);
