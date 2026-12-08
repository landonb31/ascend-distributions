import { OnboardingWizard } from "@/components/ascend/onboarding-wizard";
import { createClient } from "@/lib/supabase/server";
import {
  ensureUserOrganization,
  resolveActiveOrganization,
} from "@/lib/organizations";
import { redirect } from "next/navigation";

export const metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();

  let { active: org } = await resolveActiveOrganization(user.id);
  if (!org) {
    org = await ensureUserOrganization(
      user.id,
      user.email || "",
      profile?.display_name || user.email?.split("@")[0] || "Operator"
    );
  }

  if (org.onboarding_completed) redirect("/dashboard");

  return (
    <OnboardingWizard
      organizationId={org.id}
      displayName={profile?.display_name || "there"}
    />
  );
}
