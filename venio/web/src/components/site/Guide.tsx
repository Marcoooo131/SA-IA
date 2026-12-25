import type { ReactNode } from "react";
import { cx } from "@/components/ui/cx";

/** Guides pas à pas : chapitres numérotés, chaque étape avec sa capture annotée (zones à toucher entourées en rouge). */

export type GuideStep = { title: string; text: ReactNode; img?: string; mobile?: boolean; tip?: ReactNode };
export type GuideChapter = { id: string; title: string; intro?: ReactNode; steps: GuideStep[] };

function Shot({ src, alt, mobile }: { src: string; alt: string; mobile?: boolean }) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <a href={`${base}/guide/${src}.jpg`} target="_blank" rel="noreferrer" className={cx("block overflow-hidden rounded-card border border-line bg-surface shadow-sm", mobile ? "mx-auto max-w-[300px]" : "")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${base}/guide/${src}.webp`} srcSet={`${base}/guide/${src}-s.webp ${mobile ? 420 : 640}w, ${base}/guide/${src}.webp ${mobile ? 780 : 1280}w`} sizes={mobile ? "300px" : "(min-width: 1024px) 640px, 92vw"}
        alt={alt} width={mobile ? 780 : 1280} height={mobile ? 1688 : 800} loading="lazy" decoding="async" className="h-auto w-full" />
    </a>
  );
}

export function GuideToc({ chapters }: { chapters: GuideChapter[] }) {
  return (
    <nav aria-label="Sommaire" className="rounded-frame border border-line bg-surface p-5">
      <p className="text-sm font-semibold text-ink">Sommaire</p>
      <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {chapters.map((c, i) => (
          <li key={c.id}><a href={`#${c.id}`} className="text-ink-muted underline-offset-2 hover:text-ink hover:underline">{i + 1}. {c.title}</a></li>
        ))}
      </ol>
    </nav>
  );
}

export function GuideChapters({ chapters }: { chapters: GuideChapter[] }) {
  let n = 0;
  return (
    <div className="space-y-20">
      {chapters.map((c, ci) => (
        <section key={c.id} id={c.id} className="scroll-mt-24">
          <p className="text-sm font-semibold text-signal-strong">Chapitre {ci + 1}</p>
          <h2 className="mt-1 font-display text-3xl font-semibold text-ink md:text-4xl">{c.title}</h2>
          {c.intro && <div className="mt-3 max-w-3xl text-ink-muted">{c.intro}</div>}
          <ol className="mt-8 space-y-12">
            {c.steps.map((s) => {
              n += 1;
              return (
                <li key={s.title} className={cx("grid gap-6", s.img && (s.mobile ? "md:grid-cols-[1fr_300px]" : "lg:grid-cols-[minmax(0,13fr)_minmax(0,21fr)]"), "md:items-start")}>
                  <div>
                    <p className="flex items-center gap-3">
                      <span className="tabular grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-white">{n}</span>
                      <span className="text-lg font-semibold text-ink">{s.title}</span>
                    </p>
                    <div className="mt-3 space-y-2 text-ink-muted [&_strong]:text-ink">{s.text}</div>
                    {s.tip && <p className="mt-4 rounded-card border border-signal/40 bg-signal/5 px-4 py-3 text-sm text-ink">💡 {s.tip}</p>}
                  </div>
                  {s.img && <Shot src={s.img} alt={s.title} mobile={s.mobile} />}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

export const Key = ({ children }: { children: ReactNode }) => <strong className="rounded bg-sunken px-1.5 py-0.5 font-semibold text-ink">{children}</strong>;
export const Code = ({ children }: { children: ReactNode }) => <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[0.95em] text-ink">{children}</code>;
