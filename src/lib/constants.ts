export const APP_NAME = "ASCEND";
export const COMPANY_NAME = "ASCEND Systems LLC";
export const COMPANY_URL = "https://ascendsystemsllc.com";
export const APP_URL = "https://ascenddistributions.com";
export const APP_TAGLINE = "Everything you operate. One place to manage it.";
export const APP_DESCRIPTION =
  "ASCEND is the business command center for entrepreneurs, founders, and operators — finances, businesses, AI agents, and integrations in one dashboard.";

export const NAV_LINKS = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
] as const;

export type NavSection = {
  title: string;
  items: { href: string; label: string; icon: string }[];
};

export const DASHBOARD_NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [{ href: "/dashboard", label: "Command Center", icon: "LayoutDashboard" }],
  },
  {
    title: "Management",
    items: [
      { href: "/dashboard/businesses", label: "Businesses", icon: "Building2" },
      { href: "/dashboard/agents", label: "AI Agents", icon: "Bot" },
      { href: "/dashboard/software", label: "Software & Apps", icon: "AppWindow" },
      { href: "/dashboard/integrations", label: "Integrations", icon: "Plug" },
    ],
  },
  {
    title: "Financials",
    items: [
      { href: "/dashboard/transactions", label: "Transactions", icon: "ArrowLeftRight" },
      { href: "/dashboard/revenue", label: "Revenue", icon: "TrendingUp" },
      { href: "/dashboard/expenses", label: "Expenses", icon: "TrendingDown" },
      { href: "/dashboard/profit-loss", label: "Profit & Loss", icon: "PieChart" },
      { href: "/dashboard/reports", label: "Reports", icon: "FileText" },
    ],
  },
  {
    title: "Account",
    items: [
      { href: "/dashboard/team", label: "Team Members", icon: "Users" },
      { href: "/dashboard/organization", label: "Organization", icon: "Building2" },
      { href: "/dashboard/profile", label: "Profile", icon: "Users" },
      { href: "/dashboard/subscription", label: "Subscription", icon: "CreditCard" },
      { href: "/dashboard/settings", label: "Settings", icon: "Settings" },
      { href: "/dashboard/security", label: "Security", icon: "Shield" },
    ],
  },
];

/** Flat list for simple lookups */
export const DASHBOARD_NAV = DASHBOARD_NAV_SECTIONS.flatMap((s) => s.items);

export const ADMIN_NAV = [
  { href: "/admin", label: "Overview", icon: "LayoutDashboard" },
  { href: "/admin/launch", label: "Launch Control", icon: "Rocket" },
  { href: "/admin/users", label: "Users", icon: "Users" },
  { href: "/admin/organizations", label: "Organizations", icon: "Building2" },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: "CreditCard" },
  { href: "/admin/integrations", label: "Integrations", icon: "Plug" },
  { href: "/admin/requests", label: "Account Requests", icon: "FileText" },
  { href: "/admin/system", label: "System Health", icon: "Activity" },
] as const;

export const FEATURES = [
  {
    title: "Command Center",
    description:
      "See combined revenue, expenses, profit, and operational health across every business you run.",
    icon: "LayoutDashboard",
  },
  {
    title: "Multi-Business Management",
    description:
      "Track brands, products, and ventures side by side — or roll them into one consolidated view.",
    icon: "Building2",
  },
  {
    title: "AI Agent Tracking",
    description:
      "Monitor operating costs, API spend, hosting, and profitability for every agent and automation.",
    icon: "Bot",
  },
  {
    title: "Integrations Marketplace",
    description:
      "Connect supported providers when they are ready. Each integration is labeled Available or Awaiting configuration — never shown as connected until authenticated.",
    icon: "Plug",
  },
  {
    title: "Financial Intelligence",
    description:
      "Understand what is profitable — businesses, applications, and agents — with trusted, real data.",
    icon: "PieChart",
  },
  {
    title: "Team & Permissions",
    description:
      "Invite owners, administrators, managers, and viewers with organization-level access control.",
    icon: "Users",
  },
] as const;

export const FAQ_ITEMS = [
  {
    question: "What is ASCEND?",
    answer:
      "ASCEND is a business command center from ASCEND Systems LLC. It helps you manage businesses, finances, AI agents, software, and integrations in one place.",
  },
  {
    question: "Is ASCEND a music distribution company?",
    answer:
      "No. ASCEND is a business management and financial intelligence platform. It is developed, owned, and powered by ASCEND Systems LLC.",
  },
  {
    question: "Do I have to connect bank accounts?",
    answer:
      "No. You can start with manual transaction entry and connect integrations when you are ready. ASCEND never asks for your banking passwords.",
  },
  {
    question: "How are financial metrics calculated?",
    answer:
      "Every metric is calculated from connected integrations or transactions you enter. ASCEND never displays fabricated financial data.",
  },
  {
    question: "Can I manage multiple businesses?",
    answer:
      "Yes. Create multiple businesses under one organization, switch between them, or view them collectively.",
  },
  {
    question: "What integrations are available?",
    answer:
      "ASCEND includes a marketplace for financial, ecommerce, development, AI, and productivity providers. Providers marked Available can be connected with your own credentials. Others remain Awaiting configuration until platform setup is complete. ASCEND never fabricates connected states or financial data.",
  },
  {
    question: "Who owns ASCEND?",
    answer:
      "ASCEND is developed, owned, operated, and backed by ASCEND Systems LLC (ascendsystemsllc.com).",
  },
] as const;

export const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Create your organization",
    description: "Sign up and set up your ASCEND workspace in minutes.",
  },
  {
    step: "02",
    title: "Add businesses & agents",
    description: "Register the ventures, software, and AI systems you operate.",
  },
  {
    step: "03",
    title: "Track finances",
    description: "Enter transactions manually or connect supported integrations.",
  },
  {
    step: "04",
    title: "Operate from Command Center",
    description: "Monitor profit, spend, and performance across your entire ecosystem.",
  },
] as const;

export const STATS = [
  { label: "Modules", value: "5" },
  { label: "Integration categories", value: "5" },
  { label: "Org roles", value: "4" },
  { label: "Parent company", value: "ASCEND Systems" },
] as const;

export const ONBOARDING_GOALS = [
  { id: "personal", label: "Personal finances" },
  { id: "businesses", label: "Businesses" },
  { id: "software", label: "Software products" },
  { id: "agents", label: "AI agents" },
] as const;

export const DATE_RANGE_PRESETS = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "quarter", label: "This quarter" },
  { id: "year", label: "This year" },
  { id: "custom", label: "Custom" },
] as const;
