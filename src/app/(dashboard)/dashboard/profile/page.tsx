import { PageHeader } from "@/components/ascend/page-header";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm } from "@/components/dashboard/profile-form";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .single();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Profile"
        description="Manage how your name appears across ASCEND."
      />
      <ProfileForm profile={profile} userId={user.id} email={user.email || ""} />
    </div>
  );
}
