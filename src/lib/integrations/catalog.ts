export type IntegrationCategory =
  | "financial"
  | "ecommerce"
  | "development"
  | "ai"
  | "productivity";

export type IntegrationProvider = {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  permissions: string;
  /** true when adapter code exists (not a placeholder). */
  isImplemented: boolean;
};

export const INTEGRATION_CATEGORY_LABELS: Record<IntegrationCategory, string> = {
  financial: "Financial",
  ecommerce: "E-commerce",
  development: "Development & Hosting",
  ai: "AI & API Providers",
  productivity: "Productivity",
};

export const INTEGRATION_CATALOG: IntegrationProvider[] = [
  {
    id: "stripe",
    name: "Stripe",
    category: "financial",
    description: "Connect a Stripe account to sync charges, refunds, and balances into ASCEND.",
    permissions: "Read payment and balance data.",
    isImplemented: true,
  },
  {
    id: "paypal",
    name: "PayPal",
    category: "financial",
    description: "Connect PayPal REST credentials to import transactions and balances.",
    permissions: "Read transaction history.",
    isImplemented: true,
  },
  {
    id: "plaid",
    name: "Plaid",
    category: "financial",
    description:
      "Link bank accounts for balances and transactions (Sandbox until production credentials are approved).",
    permissions: "Read-only account and transaction access.",
    isImplemented: true,
  },
  {
    id: "quickbooks",
    name: "QuickBooks",
    category: "financial",
    description: "Connect QuickBooks Online to sync purchases and expense categories.",
    permissions: "Read accounting data.",
    isImplemented: true,
  },
  {
    id: "shopify",
    name: "Shopify",
    category: "ecommerce",
    description: "Connect a Shopify store to sync orders, refunds, and product revenue.",
    permissions: "Read orders and products.",
    isImplemented: true,
  },
  {
    id: "woocommerce",
    name: "WooCommerce",
    category: "ecommerce",
    description: "Connect a WooCommerce store via REST keys to import sales and refunds.",
    permissions: "Read orders via REST API keys.",
    isImplemented: true,
  },
  {
    id: "github",
    name: "GitHub",
    category: "development",
    description: "Connect GitHub for repository metadata and connection health (not financial sync).",
    permissions: "Read repository metadata.",
    isImplemented: true,
  },
  {
    id: "vercel",
    name: "Vercel",
    category: "development",
    description: "Connect Vercel for project and deployment metadata (not billing sync).",
    permissions: "Read project and deployment data.",
    isImplemented: true,
  },
  {
    id: "supabase",
    name: "Supabase",
    category: "development",
    description: "Connect a Supabase project for status and management metadata.",
    permissions: "Read project metrics.",
    isImplemented: true,
  },
  {
    id: "openai",
    name: "OpenAI",
    category: "ai",
    description:
      "Connect an OpenAI API key for model visibility and spend when the Costs API is available.",
    permissions: "Read usage and billing when available.",
    isImplemented: true,
  },
  {
    id: "anthropic",
    name: "Anthropic",
    category: "ai",
    description: "Connect Anthropic for model listing. Spend is marked unavailable when not exposed by the API.",
    permissions: "Read model metadata; billing not fabricated.",
    isImplemented: true,
  },
  {
    id: "google_workspace",
    name: "Google Workspace",
    category: "productivity",
    description: "Connect Google for Drive metadata context (not Admin SDK or financial data).",
    permissions: "Read selected Drive metadata.",
    isImplemented: true,
  },
  {
    id: "notion",
    name: "Notion",
    category: "productivity",
    description: "Connect Notion for workspace search metadata (not financial sync).",
    permissions: "Read selected pages and databases.",
    isImplemented: true,
  },
];
