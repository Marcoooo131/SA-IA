import type { ReactNode } from "react";
import { basePage, resolveDesign } from "@/lib/page-design";
import { pageStyle } from "./page/pageStyle";

/** Pages ouvertes par un client depuis un message (gérer son rendez-vous, laisser un avis, rappel après un appel) : même ambiance que la page de base. */
export function ClientShell({ children }: { children: ReactNode }) {
  const { style } = pageStyle(resolveDesign(basePage(1)));
  return <div style={style} className="brand-scope pp min-h-dvh" data-template="nuit" data-dark data-corners="rond">{children}</div>;
}
