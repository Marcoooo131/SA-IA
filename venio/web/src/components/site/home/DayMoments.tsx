"use client";
// Quatre moments de la journée, dans l'ordre. Sur téléphone, la conversation s'ouvre sous le moment choisi ;
// sur grand écran, elle s'affiche à côté.
import { CalendarCheck, PhoneMissed, Star, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/components/ui";
import { fr } from "@/lib/typo";
import { SCENES, type Scene } from "@/content/scenes";

const ICONS = { missed: PhoneMissed, booked: CalendarCheck, wallet: Wallet, star: Star };

function Conversation({ s }: { s: Scene }) {
  return (
    <div className="flex min-h-[340px] flex-col justify-center gap-2.5 rounded-frame bg-sunken p-5 md:p-8">
      <p className="mb-2 text-sm text-ink-muted">Conversation d&apos;exemple avec {s.contact}</p>
      {s.lines.map((l, i) => {
        const style = { animationDelay: `${i * 220}ms` };
        if (l.kind === "event") {
          const I = ICONS[l.icon ?? "booked"];
          return <p key={i} style={style} className="bubble-in my-1.5 flex items-center gap-2.5 text-[15px] font-medium text-ink"><span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", l.icon === "missed" ? "bg-ink text-white" : "bg-signal text-ink")}><I aria-hidden className="h-4 w-4" /></span>{fr(l.text)}</p>;
        }
        return (
          <p key={i} style={style} className={cx("bubble-in max-w-[88%] rounded-[18px] px-4 py-2.5 leading-snug [overflow-wrap:anywhere]", l.kind === "me" ? "self-start rounded-bl-[5px] bg-surface text-ink" : "self-end rounded-br-[5px] bg-ink text-white")}>
            <span className="sr-only">{l.kind === "me" ? "Veanio, pour le salon : " : "La cliente : "}</span>{fr(l.text)}
          </p>
        );
      })}
    </div>
  );
}

export function DayMoments() {
  const [active, setActive] = useState(0);
  return (
    <div className="grid gap-x-16 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)]">
      <ol className="divide-y divide-line border-y border-line">
        {SCENES.map((s, i) => {
          const on = i === active;
          return (
            <li key={s.key}>
              <h3>
                <button type="button" aria-expanded={on} aria-controls={`moment-${s.key}`} onClick={() => setActive(i)}
                  className="group grid w-full grid-cols-[4.25rem_1fr_auto] items-center gap-2 py-4 text-left md:grid-cols-[5.5rem_1fr_auto] md:py-5">
                  <span className={cx("tabular text-lg transition-colors", on ? "font-semibold text-ink" : "text-ink-subtle")}>{s.time}</span>
                  <span className={cx("t-h3 transition-colors", !on && "text-ink-muted group-hover:text-ink")}>{s.title}</span>
                  <span aria-hidden className={cx("h-3 w-3 rounded-full border-2 transition-colors", on ? "border-signal bg-signal" : "border-line-strong")} />
                </button>
              </h3>
              <div id={`moment-${s.key}`} hidden={!on} className="panel-in pb-6 md:pl-[6rem]">
                <p className="max-w-lg text-ink-muted">{fr(s.text)}</p>
                <Link href={s.href} className="link mt-4 inline-block">{s.cta}</Link>
                <div className="mt-6 lg:hidden"><Conversation s={s} /></div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="hidden lg:block" key={SCENES[active].key}><Conversation s={SCENES[active]} /></div>
    </div>
  );
}
