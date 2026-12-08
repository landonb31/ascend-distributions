"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type Prefs = {
  emailProduct: boolean;
  emailSecurity: boolean;
  emailBilling: boolean;
  emailTeam: boolean;
};

type AccountRequest = {
  id: string;
  request_type: string;
  status: string;
  created_at: string;
};

export function AccountPreferencesPanel() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [requests, setRequests] = useState<AccountRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [pendingDeletionId, setPendingDeletionId] = useState<string | null>(null);
  const [downloadPath, setDownloadPath] = useState<string | null>(null);

  async function reload() {
    const [prefsRes, reqRes] = await Promise.all([
      fetch("/api/account/notifications"),
      fetch("/api/account/requests"),
    ]);
    const prefsData = await prefsRes.json().catch(() => ({}));
    const reqData = await reqRes.json().catch(() => ({}));
    if (prefsData.preferences) setPrefs(prefsData.preferences);
    setRequests(reqData.requests || []);
  }

  useEffect(() => {
    reload().catch(() => setError("Could not load account preferences"));
  }, []);

  async function save() {
    if (!prefs) return;
    setError(null);
    const res = await fetch("/api/account/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prefs),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not save preferences");
      toast({ title: "Save failed", description: data.error, variant: "destructive" });
      return;
    }
    toast({ title: "Saved", description: "Notification preferences updated.", variant: "success" });
  }

  async function submitRequest(requestType: "data_export" | "account_deletion") {
    setError(null);
    setDownloadPath(null);
    const res = await fetch("/api/account/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestType }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Request failed");
      toast({ title: "Request failed", description: data.error, variant: "destructive" });
      return data;
    }
    toast({ title: "Request submitted", description: data.message, variant: "success" });
    await reload();
    return data;
  }

  async function startExport() {
    startTransition(async () => {
      const created = await submitRequest("data_export");
      const requestId = created?.request?.id;
      if (!requestId) return;
      const fulfill = await fetch("/api/account/export/fulfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const data = await fulfill.json().catch(() => ({}));
      if (!fulfill.ok) {
        setError(data.error || "Export fulfillment failed");
        toast({ title: "Export failed", description: data.error, variant: "destructive" });
        return;
      }
      setDownloadPath(data.downloadPath || null);
      toast({
        title: "Export ready",
        description: "Your download link expires in 24 hours.",
        variant: "success",
      });
      await reload();
    });
  }

  async function startDeletionRequest() {
    startTransition(async () => {
      const created = await submitRequest("account_deletion");
      const requestId = created?.request?.id;
      if (requestId) {
        setPendingDeletionId(requestId);
        setDeleteOpen(true);
      }
    });
  }

  async function confirmDeletion() {
    if (!pendingDeletionId) return;
    startTransition(async () => {
      const res = await fetch("/api/account/deletion/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: pendingDeletionId,
          confirmEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: "Deletion blocked", description: data.error, variant: "destructive" });
        return;
      }
      if (data.requiresAdminReview) {
        toast({
          title: "Needs review",
          description: (data.blockers || []).join(" ") || "An administrator must review this request.",
          variant: "default",
        });
      } else if (data.completed) {
        toast({
          title: "Account scheduled",
          description: "Deletion completed. You may be signed out.",
          variant: "success",
        });
      }
      setDeleteOpen(false);
      await reload();
    });
  }

  function toggle(key: keyof Prefs) {
    setPrefs((prev) => (prev ? { ...prev, [key]: !prev[key] } : prev));
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-zinc-100">Email notifications</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Choose which ASCEND emails you want to receive.
          </p>
        </div>
        {!prefs ? (
          <p className="text-sm text-zinc-500">Loading preferences…</p>
        ) : (
          <div className="space-y-3">
            {(
              [
                ["emailProduct", "Product updates"],
                ["emailSecurity", "Security alerts"],
                ["emailBilling", "Billing notices"],
                ["emailTeam", "Team invitations"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-3 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  onChange={() => toggle(key)}
                  className="h-4 w-4 rounded border-white/20 bg-zinc-950"
                />
                {label}
              </label>
            ))}
            <Button
              type="button"
              onClick={save}
              className="bg-sky-600 hover:bg-sky-500"
              disabled={pending}
            >
              Save preferences
            </Button>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-3">
        <h2 className="text-sm font-medium text-zinc-100">Data & account</h2>
        <p className="text-sm text-zinc-500">
          Exports are organization-scoped and expire in 24 hours. Deletion requires email
          confirmation and may need administrator review when you own shared organizations.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="border-white/10"
            disabled={pending}
            onClick={startExport}
          >
            Request data export
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-rose-500/40 text-rose-300 hover:bg-rose-500/10"
            disabled={pending}
            onClick={startDeletionRequest}
          >
            Request account deletion
          </Button>
        </div>
        {downloadPath && (
          <Alert variant="success">
            <AlertTitle>Export ready</AlertTitle>
            <AlertDescription>
              <a href={downloadPath} className="underline underline-offset-2">
                Download your export
              </a>{" "}
              (single-use style link; expires in 24 hours).
            </AlertDescription>
          </Alert>
        )}
        {requests.length > 0 && (
          <ul className="space-y-1 text-xs text-zinc-500">
            {requests.slice(0, 5).map((r) => (
              <li key={r.id}>
                {r.request_type} · {r.status} · {new Date(r.created_at).toLocaleString()}
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && <p className="text-sm text-rose-300">{error}</p>}

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm account deletion</DialogTitle>
            <DialogDescription>
              Type your account email to confirm. If you are the sole owner of an organization with
              other members, deletion will remain pending for ASCEND administrator review.
            </DialogDescription>
          </DialogHeader>
          <input
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            placeholder="you@example.com"
            type="email"
            className="mt-2 w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-zinc-100"
            aria-label="Confirm email"
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" className="border-white/10" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-rose-600 hover:bg-rose-500"
              disabled={pending || !confirmEmail}
              onClick={confirmDeletion}
            >
              Confirm deletion
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
