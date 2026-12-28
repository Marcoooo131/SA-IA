"use client";
import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Input, cx } from "@/components/ui";

/** Réduit l'image dans le navigateur (téléphone : photos de plusieurs Mo) ; le serveur la ré-encode ensuite. */
async function resizeImage(file: File, maxW: number, maxH: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", 0.85);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

export function ImageField({ label, hint, value, onChange, maxW, maxH, square }: {
  label: string; hint: string; value: string | null; onChange: (v: string | null) => void; maxW: number; maxH: number; square?: boolean;
}) {
  const [error, setError] = useState("");
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setError("Formats acceptés : PNG, JPEG ou WebP."); return; }
    try { setError(""); onChange(await resizeImage(file, maxW, maxH)); } catch { setError("Image illisible."); }
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className={cx("grid place-items-center overflow-hidden rounded-card border border-dashed border-line-strong bg-sunken", square ? "aspect-square w-40" : "aspect-[5/2] w-full")}>
        {value
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={value} alt={`Aperçu : ${label.toLowerCase()}`} className={cx("h-full w-full", square ? "object-contain p-2" : "object-cover")} />
          : <ImagePlus aria-hidden className="h-8 w-8 text-ink-subtle" />}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="cursor-pointer font-medium underline">
          {value ? "Changer" : "Ajouter"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} />
        </label>
        {value && <button type="button" className="text-ink-muted underline" onClick={() => onChange(null)}>Retirer</button>}
      </div>
      <p className="text-xs text-ink-muted">{hint}</p>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Prix saisi en euros (virgule ou point, 2 décimales), enregistré en centimes. */
export function PriceInput({ cents, onChange, placeholder = "Non affiché" }: { cents: number | null; placeholder?: string; onChange: (c: number | null) => void }) {
  const written = (c: number | null) => (c === null || c === undefined ? "" : String(c / 100).replace(".", ","));
  const [text, setText] = useState(written(cents)), last = useRef(cents);
  // Le prix a changé ailleurs que dans ce champ (Veanio, par exemple) : il s'affiche.
  useEffect(() => { if (cents !== last.current) { last.current = cents; setText(written(cents)); } }, [cents]);
  return (
    <Input inputMode="decimal" value={text} placeholder={placeholder} onChange={(e) => {
      const v = e.target.value.trim();
      if (!/^\d{0,7}([.,]\d{0,2})?$/.test(v)) return;
      setText(v);
      last.current = v === "" || v === "," || v === "." ? null : Math.round(Number(v.replace(",", ".")) * 100);
      onChange(last.current);
    }} />
  );
}

