import Link from "next/link";
import { PageHeader } from "@/components/ascend/page-header";
import { AccountPreferencesPanel } from "@/components/ascend/account-preferences-panel";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Security" };

export default function SecurityPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Security & privacy"
        description="Password recovery, notification preferences, and account data controls."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-3">
          <h2 className="text-sm font-medium text-zinc-100">Password</h2>
          <p className="text-sm text-zinc-500">
            Reset your password through the secure email recovery flow. ASCEND never stores
            plaintext passwords.
          </p>
          <Button asChild variant="outline" className="border-white/10">
            <Link href="/forgot-password">Reset password</Link>
          </Button>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-3">
          <h2 className="text-sm font-medium text-zinc-100">Integrations</h2>
          <p className="text-sm text-zinc-500">
            Credentials are encrypted server-side when configured. Revoke connections anytime.
            ASCEND never collects banking passwords.
          </p>
          <Button asChild variant="outline" className="border-white/10">
            <Link href="/dashboard/integrations">Manage integrations</Link>
          </Button>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-3">
          <h2 className="text-sm font-medium text-zinc-100">Profile</h2>
          <p className="text-sm text-zinc-500">Update your display name and profile details.</p>
          <Button asChild variant="outline" className="border-white/10">
            <Link href="/dashboard/profile">Edit profile</Link>
          </Button>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-3">
          <h2 className="text-sm font-medium text-zinc-100">Organization</h2>
          <p className="text-sm text-zinc-500">
            Rename your workspace, review your role, or leave an organization when permitted.
          </p>
          <Button asChild variant="outline" className="border-white/10">
            <Link href="/dashboard/organization">Organization settings</Link>
          </Button>
        </div>
      </div>

      <AccountPreferencesPanel />
    </div>
  );
}
