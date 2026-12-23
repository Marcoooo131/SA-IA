"use client";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Inbox } from "@/components/inbox/Inbox";
import { OldMessages } from "@/components/inbox/OldMessages";
import { Templates } from "@/components/inbox/Templates";
import { PageSkeleton } from "@/components/motion";
import { Tabs } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { DEMO } from "@/lib/routes";

export default function MessagesPage() {
  const me = useMe();
  const [tab, setTab] = useState<"boite" | "modeles">("boite");
  const [ready, setReady] = useState<boolean | null>(null);   // ancien écran tant que la base n'a pas reçu la mise à jour
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("onglet") === "modeles") setTab("modeles");
    if (DEMO) { setReady(false); return; }
    api("/inbox?vue=a_moi").then(() => setReady(true)).catch((e) => setReady(!(e instanceof ApiError && e.code === "migration_missing")));
  }, []);
  if (ready === null) return <PageSkeleton rows={5} />;
  if (!ready) return <OldMessages />;
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-semibold tracking-tight">Messages</h1><p className="mt-1 text-ink-muted">Appels manqués et messages de votre page, au même endroit.</p></div>
      <Tabs label="Messages" value={tab} onChange={setTab} items={[{ value: "boite" as const, label: "Boîte de réception" }, { value: "modeles" as const, label: "Modèles de messages" }]} />
      {tab === "boite" ? <Inbox /> : <Templates key={me.tenant.id} />}
    </div>
  );
}
