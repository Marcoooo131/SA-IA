"use client";
// Conversation SMS d'exemple qui se joue dans un téléphone : « … » qui tape, puis la bulle.
// Elle démarre quand elle devient visible et recommence en boucle. Sans animation : tout est affiché.
import { CalendarCheck, PhoneMissed, Star, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/ui";

export type ChatLine =
  | { kind: "me" | "them"; text: string }
  | { kind: "event"; text: string; icon?: "missed" | "booked" | "wallet" | "star" };

const ICONS = { missed: PhoneMissed, booked: CalendarCheck, wallet: Wallet, star: Star };

export function PhoneChat({ lines, contact, time, className }: { lines: ChatLine[]; contact: string; time: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(lines.length);
  const [typing, setTyping] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const play = () => {
      timers.forEach(clearTimeout); timers = [];
      setShown(0); setTyping(false);
      let t = 500;
      lines.forEach((l, i) => {
        if (l.kind !== "event") {
          timers.push(setTimeout(() => setTyping(true), t));
          t += 900 + Math.min(l.text.length * 12, 900);
        }
        timers.push(setTimeout(() => { setTyping(false); setShown(i + 1); }, t));
        t += 900;
      });
      timers.push(setTimeout(() => setRun((r) => r + 1), t + 3500));
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { play(); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => { io.disconnect(); timers.forEach(clearTimeout); };
  }, [lines, run]);

  const next = lines[shown];
  return (
    <div ref={ref} className={cx("mx-auto w-[290px] rounded-[2.4rem] border border-ink/15 bg-ink p-2.5 shadow-float", className)}
      role="img" aria-label={`Conversation d'exemple avec ${contact} : ${lines.map((l) => l.text).join(" · ")}`}>
      <div className="relative flex h-[540px] flex-col overflow-hidden rounded-[1.9rem] bg-[#f4f2ee]">
        <span aria-hidden className="absolute left-1/2 top-2 z-10 h-5 w-20 -translate-x-1/2 rounded-full bg-ink" />
        <div aria-hidden className="flex items-center justify-between px-6 pt-2.5 text-[11px] font-semibold text-ink"><span>{time}</span><span>5G</span></div>
        <div aria-hidden className="mt-5 flex flex-col items-center border-b border-ink/10 pb-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-ink/80 text-sm font-semibold text-white">{contact.charAt(0)}</span>
          <span className="mt-1 text-xs font-medium text-ink">{contact}</span>
        </div>
        <div aria-hidden className="flex flex-1 flex-col justify-end gap-2 overflow-hidden px-3 pb-4">
          {lines.slice(0, shown).map((l, i) => {
            if (l.kind === "event") {
              const I = ICONS[l.icon ?? "booked"];
              return (
                <div key={`${run}-${i}`} className="chat-pop mx-auto flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-ink shadow-sm">
                  <I className={cx("h-3.5 w-3.5", l.icon === "missed" ? "text-danger" : "text-success")} strokeWidth={2} />{l.text}
                </div>
              );
            }
            return (
              <p key={`${run}-${i}`} className={cx("chat-pop max-w-[82%] rounded-2xl px-3 py-2 text-[13px] leading-snug",
                l.kind === "me" ? "self-end rounded-br-md bg-[#2f6fed] text-white" : "self-start rounded-bl-md bg-white text-ink")}>{l.text}</p>
            );
          })}
          {typing && next && next.kind !== "event" && (
            <span className={cx("chat-pop flex gap-1 rounded-2xl px-3 py-2.5", next.kind === "me" ? "self-end bg-[#2f6fed]/80" : "self-start bg-white")}>
              {[0, 1, 2].map((d) => <i key={d} className={cx("typing-dot h-1.5 w-1.5 rounded-full", next.kind === "me" ? "bg-white" : "bg-ink/50")} style={{ animationDelay: `${d * 150}ms` }} />)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
