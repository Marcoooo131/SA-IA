import { NextResponse, type NextRequest } from "next/server";

// Transmet à l'API l'adresse réelle du visiteur, accompagnée de la clé partagée VENIO_PROXY_KEY : l'API ne fait
// confiance à cette adresse (limites anti-abus) que si la clé est la bonne. Les valeurs envoyées par le
// navigateur sous ces noms sont toujours écrasées.
export function middleware(req: NextRequest) {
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

export const config = { matcher: "/api/:path*" };
