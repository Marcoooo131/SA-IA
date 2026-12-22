import Link from "next/link";
import type { ReactNode } from "react";
import { Logo, cx } from "@/components/ui";

/** Cadre des pages de compte (inscription, connexion, mot de passe) : même en-tête, même largeur, sortie toujours visible. */
export function AuthShell({ title, intro, aside, action, children }: { title: string; intro?: ReactNode; aside?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className={cx("min-h-dvh bg-surface", !!aside && "lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
      <div className="flex min-h-dvh flex-col">
        <header className={cx("flex h-16 items-center justify-between gap-4 px-5 md:px-8", !aside && "wrap")}>
          <Link href="/" aria-label="Veanio, accueil"><Logo className="text-lg" /></Link>
          <p className="text-[15px] text-ink-muted">{action}</p>
        </header>
        <main className={cx("mx-auto w-full flex-1 px-5 pb-16 pt-8 md:px-8 md:pt-14", aside ? "max-w-[640px]" : "max-w-[480px]")}>
          <h1 className="t-h2">{title}</h1>
          {intro && <p className="mt-3 text-ink-muted">{intro}</p>}
          <div className="mt-8">{children}</div>
        </main>
      </div>
      {aside && <aside className="bg-signal px-5 py-12 text-ink md:px-8 lg:px-14 lg:py-0"><div className="mx-auto flex max-w-[640px] flex-col justify-center lg:sticky lg:top-0 lg:h-dvh lg:max-w-md">{aside}</div></aside>}
    </div>
  );
}
