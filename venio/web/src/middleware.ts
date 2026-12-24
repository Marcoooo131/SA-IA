import { NextResponse, type NextRequest } from "next/server";

// Transmet à l'API l'adresse réelle du visiteur, accompagnée de la clé partagée VENIO_PROXY_KEY : l'API ne fait
// confiance à cette adresse (limites anti-abus) que si la clé est la bonne. Les valeurs envoyées par le
// navigateur sous ces noms sont toujours écrasées.
export function middleware(req: NextRequest) {
  // Adresses techniques (Render et l'ancienne copie Netlify) : les pages redirigent définitivement vers veanio.fr, pour que
  // Google n'indexe qu'une seule adresse. Les aperçus Netlify d'une modification (deploy-preview-…) restent consultables. L'API reste servie telle quelle (webhooks Stripe, Twilio, téléphone).
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase();
  if ((host.endsWith(".onrender.com") || host === "venio-rdv.netlify.app") && !req.nextUrl.pathname.startsWith("/api/") && (req.method === "GET" || req.method === "HEAD")) {
    const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://veanio.fr").replace(/\/$/, "");
    return NextResponse.redirect(`${site}${req.nextUrl.pathname}${req.nextUrl.search}`, 301);
  }
  if (!req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  const headers = new Headers(req.headers);
  headers.delete("x-venio-proxy-key");
  headers.delete("x-venio-client-ip");
  const key = process.env.VENIO_PROXY_KEY;
  if (key) {
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("true-client-ip")
      || (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    if (ip) {
      headers.set("x-venio-client-ip", ip);
      headers.set("x-venio-proxy-key", key);
    }
  }
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/api/:path*", "/((?!_next/|favicon|icons/|captures/|video/).*)"] };
