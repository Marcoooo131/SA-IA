"use client";
import { use, useEffect, useState } from "react";
import { ClientShell } from "@/components/ClientShell";
import { Alert, Logo, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function Page({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = use(params);
  const [state, setState] = useState<{ ok?: boolean; name?: string; error?: string }>({});
  useEffect(() => {
    api<{ ok: boolean; tenant_name: string }>(`/public/${slug}/waitlist/leave/${token}`, { method: "POST" })
      .then((r) => setState({ ok: true, name: r.tenant_name })).catch((e) => setState({ error: errorMessage(e) }));
  }, [slug, token]);
  return (
    <ClientShell><main className="mx-auto max-w-lg px-5 py-10">
      <Logo className="mb-8" />
      {!state.ok && !state.error && <Spinner />}
      {state.error && <Alert>{state.error}</Alert>}
      {state.ok && <Alert kind="success" title="C'est noté">Vous ne recevrez plus d&apos;alertes de créneaux libérés de {state.name}.</Alert>}
    </main></ClientShell>
  );
}
