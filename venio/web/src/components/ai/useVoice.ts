"use client";
// Le tour de parole de Veanio, commun au plein écran et à la petite icône : on touche, il écoute, répond, puis écoute de nouveau.
// « Oui » confirme la carte affichée, et rien d'autre. Mains libres : après un silence, il faut l'appeler par son nom pour que la phrase compte.
import { useCallback, useEffect, useRef, useState } from "react";
import { buzz, calm } from "@/lib/motion";
import { WHY, called, canListen, canSpeak, hush, inApp, isBye, listen, say, spoken, wakeVoice, yesNo } from "@/lib/voice";
import type { Action, Talk, Turn } from "./conversation";
import type { Mood, Signal } from "./Orb";

const KNOWN = "veanio-voix-connue", MUTE = "veanio-voix-muette", FREE = "veanio-mains-libres";
const TALKING = 25_000, REST = 20 * 60_000;   // une phrase sans son nom compte pendant 25 s ; mains libres s'arrête après 20 min sans échange
const recall = (k: string) => { try { return !!localStorage.getItem(k); } catch { return false; } };
const keep = (k: string, on: boolean) => { try { if (on) localStorage.setItem(k, "1"); else localStorage.removeItem(k); } catch { /* stockage indisponible */ } };

/** `full` : l'écran vocal, qui écoute dès l'ouverture. Sinon l'icône, silencieuse tant qu'on ne la touche pas ou que mains libres est coupé.
 *  `onTake` : une phrase vient d'être prise en compte. `leave` : la personne a dit au revoir. */
export function useVoice(talk: Talk, { leave, full = false, onTake }: { leave: () => void; full?: boolean; onTake?: () => void }) {
  const signal = useRef<Signal>({ level: 0 }), live = useRef(talk), end = useRef(leave), taken = useRef(onTake), step = useRef(0), ear = useRef<ReturnType<typeof listen> | null>(null);
  const [mood, setMood] = useState<Mood>("idle");
  const [heard, setHeard] = useState(""), [note, setNote] = useState("");
  const [can, setCan] = useState(true), [speaks, setSpeaks] = useState(false), [typing, setTyping] = useState(false), [app, setApp] = useState(false), [mute, setMute] = useState(false), [first, setFirst] = useState(false);
  const [free, setFree] = useState(false), hands = useRef(false), talked = useRef(0), awake = useRef<{ release(): Promise<void> } | null>(null);
  const muted = useRef(false);
  useEffect(() => { live.current = talk; end.current = leave; taken.current = onTake; });

  const beat = useCallback((n: number) => { signal.current.level = Math.max(signal.current.level, n); }, []);
  /** Interrompt ce qui est en cours et ouvre une nouvelle étape ; les suites de l'ancienne sont ignorées. */
  const next = useCallback(() => { ear.current?.drop(); ear.current = null; hush(); signal.current.level = 0; return ++step.current; }, []);

  const rest = (ms: number) => new Promise((r) => setTimeout(r, calm() ? 200 : ms));
  const tell = async (id: number, words: string) => { if (muted.current || !canSpeak()) return; setMood("speak"); await say(words, beat, () => step.current === id); };
  const after = (id: number, aloud: boolean) => { if (step.current !== id) return; if (aloud && canListen()) hear(); else setMood("idle"); };

  /** Lit la réponse, puis rend la parole. */
  const answer = async (id: number, turn: Turn | null, aloud: boolean) => {
    if (step.current !== id) return;
    talked.current = Date.now();
    if (!turn) { setMood("idle"); return; }
    if (turn.error) { setMood("trouble"); await rest(1400); if (step.current !== id) return; }
    if (aloud) await tell(id, spoken(turn));
    after(id, aloud && !turn.error);
  };
  const settle = async (a: Action, ok: boolean, aloud: boolean) => {
    const id = next();
    setHeard(""); setMood(ok ? "act" : "think");
    const problem = await live.current.decide(a, ok, true);
    if (step.current !== id) return;
    if (ok) { if (!problem) buzz(18); setMood(problem ? "trouble" : "done"); await rest(problem ? 1400 : 1100); if (step.current !== id) return; }
    // Plusieurs choses préparées : la suivante est lue à son tour.
    const more = live.current.turns[live.current.turns.length - 1]?.actions?.find((x) => x.id !== a.id && (!x.state || x.state === "pending"));
    const said = problem ?? (ok ? "C'est fait." : "Très bien, je ne fais rien.");
    if (aloud) await tell(id, more ? `${said} Ensuite. ${spoken({ text: "", actions: [more] })}` : said);
    after(id, aloud);
  };
  const take = async (said: string, aloud: boolean) => {
    const id = next();
    talked.current = Date.now();
    const turns = live.current.turns, card = turns[turns.length - 1]?.actions?.find((a) => !a.state || a.state === "pending"), word = card ? yesNo(said) : null;
    if (card && word !== null) { settle(card, word, aloud); return; }
    if (await live.current.both(said)) { setHeard(""); if (step.current !== id) return; setMood("done"); if (aloud) await tell(id, "C'est fait."); after(id, aloud); return; }
    if (aloud && isBye(said)) { setHeard(said); await tell(id, "À tout à l'heure."); if (step.current !== id) return; setHeard(""); end.current(); if (!full && hands.current) hear(); else setMood("idle"); return; }
    taken.current?.();
    setMood("think");
    const reply = live.current.ask(said);
    setHeard("");
    answer(id, await reply, aloud);
  };
  const pick = async (key: string, label: string, aloud = !can || !typing) => { wakeVoice(); const id = next(); setNote(""); setMood("think"); answer(id, await live.current.quick(key, label), aloud); };

  /** `asked` : la personne vient de toucher l'orbe. Si rien n'est entendu, on le lui dit au lieu de s'éteindre en silence. */
  function hear(asked = false) {
    const id = next();
    setHeard(""); setNote(""); setTyping(false); setMood("listen");
    ear.current = listen({
      sound: beat, text: (t) => { if (step.current === id) setHeard(t); },
      done: (t) => {
        if (step.current !== id) return;
        const still = Date.now() - talked.current;
        if (hands.current) {
          const name = called(t);
          if (name === "") { talked.current = Date.now(); taken.current?.(); tell(id, "Oui ?").then(() => after(id, true)); return; }
          if (t && (name || still < TALKING)) { take(name || t, true); return; }
          setHeard("");
          if (still < REST) { setTimeout(() => { if (step.current === id) hear(); }, 350); return; }   // rien pour lui : il continue d'attendre
          setNote("Mains libres s'est arrêté après 20 minutes sans échange."); setHands(false); setMood("idle");
          return;
        }
        if (t) take(t, true); else { setMood("idle"); if (asked) setNote("Je n'ai rien entendu. Touchez l'orbe, puis parlez."); }
      },
      fail: (why) => {
        if (step.current !== id) return;
        // Micro refusé dans l'application : à la prochaine ouverture, il attend qu'on le lui demande au lieu de reposer la question.
        if (why === "app-refus" || why === "app-micro") { keep(KNOWN, false); setFirst(true); }
        setMood("idle"); setNote(WHY[why] ?? "Je ne vous entends pas. Réessayez, ou écrivez votre demande."); if (hands.current) setHands(false); if (why !== "network") setTyping(true); },
    });
  }
  const meet = () => { if (first) { keep(KNOWN, true); setFirst(false); } };
  const touch = () => { buzz(); wakeVoice(); meet(); if (mood === "listen") ear.current?.finish(); else if (mood !== "think" && mood !== "act") hear(true); };
  const type = (on: boolean) => { next(); setMood("idle"); setNote(""); setTyping(on); };
  /** Une demande écrite : la réponse s'affiche, sans être lue. */
  const write = (q: string) => { setNote(""); take(q, false); };
  /** Mains libres garde l'écran allumé, sinon le téléphone coupe le micro. */
  const setHands = (on: boolean) => {
    setFree(on); hands.current = on; keep(FREE, on); talked.current = Date.now();
    awake.current?.release().catch(() => {}); awake.current = null;
    const lock = (navigator as unknown as { wakeLock?: { request(k: string): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (on) lock?.request("screen").then((l) => { if (hands.current) awake.current = l; else l.release(); }).catch(() => {});
  };
  const toggleHands = () => { buzz(); wakeVoice(); meet(); const on = !free; setHands(on); if (on && mood !== "listen") hear(); if (!on && !full) type(false); };
  const sound = () => { const m = !mute; setMute(m); muted.current = m; keep(MUTE, m); if (m) hush(); };

  // À l'ouverture : la première fois, on explique avant d'ouvrir le micro. Ensuite l'écran vocal écoute tout de suite, et l'icône seulement en mains libres.
  useEffect(() => {
    const ok = canListen(), known = recall(KNOWN), m = recall(MUTE), on = ok && known && !inApp() && recall(FREE);
    setApp(!!inApp()); if (inApp() === "muette") setNote(WHY["app-ancienne"]);
    setCan(ok); setSpeaks(canSpeak()); setTyping(full && !ok); setMute(m); muted.current = m; setFirst(ok && !known);
    if (on) setHands(true);
    if ("speechSynthesis" in window) speechSynthesis.getVoices();
    const start = (full ? ok && known : on) ? setTimeout(() => hear(), 380) : undefined;
    const hidden = () => { if (document.hidden) { next(); setMood("idle"); } else if (hands.current) hear(); };
    document.addEventListener("visibilitychange", hidden);
    return () => { clearTimeout(start); hands.current = false; awake.current?.release().catch(() => {}); next(); document.removeEventListener("visibilitychange", hidden); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mains libres n'est pas proposé dans l'application : Android fait sonner le micro à chaque reprise, toutes les quelques secondes.
  return { signal, mood, heard, note, setNote, can, app, speaks, typing, mute, first, free, next, touch, type, write, pick, settle, take, sound, toggleHands };
}
