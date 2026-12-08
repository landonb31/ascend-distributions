// Loose schema typing retained for Supabase client generics during platform transition.
export type Database = Record<string, unknown>;

export type ChartDataPoint = {
  date: string;
  value: number;
  label?: string;
};

export type UserRole = "artist" | "label" | "admin";
export type SubscriptionPlan =
  | "free"
  | "starter"
  | "standard"
  | "pro"
  | "business"
  | "enterprise";
export type SubscriptionStatus =
  | "active"
  | "canceled"
  | "past_due"
  | "trialing"
  | "incomplete";
export type OrganizationRole = "owner" | "administrator" | "manager" | "viewer";
export type TransactionType = "income" | "expense";
export type AgentStatus = "active" | "paused" | "archived";
export type ConnectionStatus =
  | "disconnected"
  | "pending"
  | "connected"
  | "error"
  | "awaiting_configuration";

export type User = {
  id: string;
  email: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  user_id: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  website: string | null;
  location: string | null;
  social_links: Record<string, string>;
  is_public: boolean;
  follower_count: number;
  following_count: number;
  created_at: string;
  updated_at: string;
};

export type Subscription = {
  id: string;
  user_id: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  created_at: string;
  updated_at: string;
};

export type Organization = {
  id: string;
  name: string;
  slug: string | null;
  logo_url: string | null;
  billing_email: string | null;
  onboarding_completed: boolean;
  onboarding_goals: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Business = {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  industry: string | null;
  website: string | null;
  logo_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type LedgerTransaction = {
  id: string;
  organization_id: string;
  business_id: string | null;
  agent_id: string | null;
  type: TransactionType;
  amount: number;
  currency: string;
  category: string | null;
  description: string | null;
  occurred_at: string;
  source: "manual" | "csv_import" | "integration";
  created_at: string;
  updated_at: string;
};

export type AiAgent = {
  id: string;
  organization_id: string;
  business_id: string | null;
  name: string;
  description: string | null;
  status: AgentStatus;
  provider: string | null;
  monthly_operating_cost: number;
  hosting_cost: number;
  api_spend: number;
  token_usage: number;
  subscription_revenue: number;
  customer_revenue: number;
  is_connected: boolean;
  created_at: string;
  updated_at: string;
};
