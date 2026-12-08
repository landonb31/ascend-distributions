import { isSupabaseConfigured, createClient } from "@/lib/supabase/server";
import { PricingSection } from "@/components/marketing/pricing-section";
import { isCustomerPaidCheckoutEnabled } from "@/lib/stripe/config";

export const metadata = { title: "Pricing" };

export default async function PricingPage() {
  let isAuthenticated = false;

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = !!user;
  }

  const paidCheckoutEnabled = isCustomerPaidCheckoutEnabled();

  return (
    <>
      <div className="py-16 text-center px-6">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">ASCEND pricing</h1>
        <p className="mx-auto mt-4 max-w-2xl text-zinc-500">
          Starter, Pro, and Business plans. Start free; upgrade when you need more businesses,
          integrations, and team seats.
        </p>
        {!paidCheckoutEnabled && (
          <p className="mx-auto mt-4 max-w-xl text-sm text-amber-300/90">
            Paid subscriptions are not open for public purchase yet. You can create a free account
            now; paid checkout will unlock when live billing is enabled.
          </p>
        )}
      </div>
      <PricingSection
        showAll
        isAuthenticated={isAuthenticated}
        paidCheckoutEnabled={paidCheckoutEnabled}
      />
    </>
  );
}
