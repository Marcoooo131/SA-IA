// Une photo prise avec un téléphone pèse souvent 5 à 12 Mo : elle est réduite ici avant l'envoi, pour partir vite sur un chantier.
const SIDE = 2000;

export async function shrink(f: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(f, { imageOrientation: "from-image" }), k = Math.min(1, SIDE / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    return await new Promise((ok) => c.toBlob((b) => ok(b ?? f), "image/jpeg", 0.85));
  } catch { return f; }   // format inconnu du navigateur : le serveur dira s'il sait le lire
}

type Bridge = { ReactNativeWebView?: { postMessage: (m: string) => void } };
/** Dans l'application Android, l'appareil photo n'est proposé que s'il est autorisé : l'application pose la question, une fois. Ailleurs, rien à faire. */
export function askCamera(): Promise<void> {
  const app = (window as unknown as Bridge).ReactNativeWebView;
  if (!app || !/VeanioPhoto/.test(navigator.userAgent)) return Promise.resolve();
  return new Promise((ok) => {
    const done = () => { window.removeEventListener("veanio-photo", done); clearTimeout(late); ok(); };
    const late = setTimeout(done, 60_000);
    window.addEventListener("veanio-photo", done);
    app.postMessage(JSON.stringify({ photo: "autorise" }));
  });
}
