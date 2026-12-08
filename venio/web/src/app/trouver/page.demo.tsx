"use client";
// Démonstration statique : /trouver/?metier=…&ville=…
import { useEffect, useState } from "react";
import { DirectoryView } from "@/components/DirectoryView";
import { api, errorMessage } from "@/lib/api";
import { directoryTitle, type DirectoryQuery, type DirectoryResult } from "@/lib/directory";

export default function Page() {
  const empty: DirectoryQuery = { metier: "", ville: "", nom: "", dispo: "", exclure: "" };
  const [state, setState] = useState<{ result: DirectoryResult | null; q: DirectoryQuery; error: string }>({ result: null, q: empty, error: "" });
  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    const q: DirectoryQuery = { metier: u.get("metier") ?? "", ville: u.get("ville") ?? "", nom: u.get("nom") ?? "", dispo: u.get("dispo") ?? "", exclure: u.get("exclure") ?? "" };
    document.title = `${directoryTitle(q.metier, q.ville, q.nom)} — Veanio (démonstration)`;
    api<DirectoryResult>(`/directory/search?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`)
      .then((result) => setState({ result, q, error: "" }))
      .catch((e) => setState({ result: null, q, error: errorMessage(e) }));
  }, []);
  return <DirectoryView {...state} />;
}
