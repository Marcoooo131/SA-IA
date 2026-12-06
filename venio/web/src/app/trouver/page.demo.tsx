"use client";
// Démonstration statique : /trouver/?metier=…&ville=…
import { useEffect, useState } from "react";
import { DirectoryView } from "@/components/DirectoryView";
import { api, errorMessage } from "@/lib/api";
import { directoryTitle, type DirectoryResult } from "@/lib/directory";

export default function Page() {
  const [state, setState] = useState<{ result: DirectoryResult | null; metier: string; ville: string; error: string }>({ result: null, metier: "", ville: "", error: "" });
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const metier = q.get("metier") ?? "", ville = q.get("ville") ?? "";
    document.title = `${directoryTitle(metier, ville)} — Venio (démonstration)`;
    api<DirectoryResult>(`/directory/search?${new URLSearchParams({ metier, ville })}`)
      .then((result) => setState({ result, metier, ville, error: "" }))
      .catch((e) => setState({ result: null, metier, ville, error: errorMessage(e) }));
  }, []);
  return <DirectoryView {...state} />;
}
