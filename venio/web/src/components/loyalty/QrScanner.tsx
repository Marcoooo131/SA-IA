"use client";
// Lecteur de QR code : détecteur du téléphone quand il existe (Chrome Android), sinon lecture par jsQR (iPhone, Firefox, application).
import "./loyalty.css";
import { Camera, CheckCircle2, Flashlight, FlashlightOff, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Spinner, cx } from "@/components/ui";

type Detect = (v: HTMLVideoElement) => Promise<string | null>;

async function makeDetector(): Promise<Detect> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const BD = (window as any).BarcodeDetector;
  if (BD) {
    try {
      if ((await BD.getSupportedFormats()).includes("qr_code")) {
        const d = new BD({ formats: ["qr_code"] });
        return async (v) => (await d.detect(v).catch(() => []))[0]?.rawValue ?? null;
      }
    } catch { /* on passe à jsQR */ }
  }
  const jsQR = (await import("jsqr")).default;
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  return async (v) => {
    const s = Math.min(v.videoWidth, v.videoHeight);
    if (!s) return null;
    c.width = c.height = 480;   // carré central, comme le cadre affiché
    g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, 480, 480);
    return jsQR(g.getImageData(0, 0, 480, 480).data, 480, 480, { inversionAttempts: "dontInvert" })?.data || null;
  };
}

/** onCode rend un message d'erreur (la lecture reprend) ou rien (terminé). */
export function QrScanner({ onCode, hint, cta = "Scanner le QR code" }: { onCode: (value: string) => Promise<string | void>; hint: string; cta?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const handler = useRef(onCode); handler.current = onCode;
  const [on, setOn] = useState(false);
  const [state, setState] = useState<"start" | "scan" | "check" | "ok">("start");
  const [error, setError] = useState("");
  const [torch, setTorch] = useState<boolean | null>(null);
  const stop = useCallback(() => { setOn(false); setState("start"); setTorch(null); }, []);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null, alive = true;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotSupportedError");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!alive || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        track.current = stream.getVideoTracks()[0];
        const caps = track.current.getCapabilities?.() as { torch?: boolean } | undefined;
        if (caps?.torch) setTorch(false);
        video.current.srcObject = stream; await video.current.play();
        const detect = await makeDetector();
        if (!alive) return;
        setState("scan");
        let last = "", lastAt = 0;
        while (alive) {
          const value = video.current ? await detect(video.current) : null;
          if (alive && value && !(value === last && Date.now() - lastAt < 2500)) {   // même code refusé : on n'insiste pas en boucle
            last = value; setState("check"); setError("");
            const problem = await handler.current(value);
            lastAt = Date.now();
            if (!alive) return;
            if (!problem) { setState("ok"); navigator.vibrate?.(35); setTimeout(() => alive && stop(), 420); return; }
            setError(problem); setState("scan");
          }
          await new Promise((r) => setTimeout(r, 140));
        }
      } catch (e) {
        if (!alive) return;
        const name = e instanceof DOMException ? e.name : "";
        setError(name === "NotAllowedError" ? "L'appareil photo est bloqué. Autorisez-le dans les réglages du navigateur pour ce site, puis réessayez."
          : name === "NotFoundError" || name === "NotSupportedError" ? "Aucun appareil photo utilisable sur cet appareil." : "L'appareil photo n'a pas pu démarrer. Fermez les autres applications qui l'utilisent, puis réessayez.");
        stop();
      }
    })();
    return () => { alive = false; track.current = null; stream?.getTracks().forEach((t) => t.stop()); };
  }, [on, stop]);

  const toggleTorch = async () => {
    try { await track.current?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); } catch { setTorch(null); }
  };
  if (!on) return (
    <div className="space-y-3">
      <Button size="lg" className="w-full sm:w-auto" icon={<Camera className="h-5 w-5" />} onClick={() => { setError(""); setOn(true); }}>{cta}</Button>
      {error && <Alert>{error}</Alert>}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className={cx("relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-[1.4rem] bg-[#0b1220]", state === "ok" && "scan-ok")}>
        <video ref={video} playsInline muted className="absolute inset-0 h-full w-full object-cover" aria-label="Image de l'appareil photo" />
        <div className="absolute inset-[13%] rounded-[1.3rem]" style={{ boxShadow: "0 0 0 100vmax rgb(11 18 32 / .55)", containerType: "size" }}>
          {["left-0 top-0 border-r-0 border-b-0 rounded-tl-[1.3rem]", "right-0 top-0 border-l-0 border-b-0 rounded-tr-[1.3rem]", "left-0 bottom-0 border-r-0 border-t-0 rounded-bl-[1.3rem]", "right-0 bottom-0 border-l-0 border-t-0 rounded-br-[1.3rem]"].map((c) => <i key={c} aria-hidden className={`scan-corner ${c}`} />)}
          {state === "scan" && <span aria-hidden className="scan-line" style={{ "--scan-h": "calc(100cqh - 2px)" } as React.CSSProperties} />}
          <span className="absolute inset-0 grid place-items-center text-white">
            {(state === "start" || state === "check") && <Spinner className="h-8 w-8" />}
            {state === "ok" && <CheckCircle2 aria-hidden className="lc-pop h-16 w-16 text-[#4ade80]" strokeWidth={1.75} />}
          </span>
        </div>
        <button type="button" onClick={stop} aria-label="Fermer le scanner" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white"><X className="h-5 w-5" /></button>
        {torch !== null && <button type="button" onClick={toggleTorch} aria-pressed={torch} aria-label={torch ? "Éteindre la lampe" : "Allumer la lampe"} className="absolute left-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white">{torch ? <FlashlightOff className="h-5 w-5" /> : <Flashlight className="h-5 w-5" />}</button>}
      </div>
      <p role="status" className="text-center text-sm text-ink-muted">{state === "start" ? "Ouverture de l'appareil photo…" : state === "check" ? "Vérification de la carte…" : state === "ok" ? "Carte reconnue" : hint}</p>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
