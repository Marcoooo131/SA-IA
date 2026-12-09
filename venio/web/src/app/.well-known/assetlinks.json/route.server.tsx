// Digital Asset Links : prouve à Android que l'application Veanio (fr.veanio.app) appartient à veanio.fr,
// ce qui l'ouvre en plein écran, sans barre d'adresse. Empreinte(s) SHA-256 du certificat de signature dans
// VEANIO_ANDROID_SHA256 (séparées par des virgules).
export const dynamic = "force-dynamic";

export function GET() {
  const prints = (process.env.VEANIO_ANDROID_SHA256 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const body = prints.length ? [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: "fr.veanio.app", sha256_cert_fingerprints: prints },
  }] : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
