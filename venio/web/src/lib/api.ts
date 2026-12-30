import { LANGUE, messageApi } from "@/langues/langue";
import { DEMO } from "./routes";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Le nom d'un champ, dans les mots de l'écran : « phone » ne dit rien à personne. */
const FIELDS: Record<string, string> = { phone: "le numéro de téléphone", email: "l'adresse e-mail", first_name: "le prénom", last_name: "le nom", name: "le nom", duration_min: "la durée", price_cents: "le prix", start: "l'heure de début", start_time: "l'heure de début",
  starts_at: "le début", end: "l'heure de fin", end_time: "l'heure de fin", ends_at: "la fin", start_on: "le premier jour", end_on: "le dernier jour", note: "la note", password: "le mot de passe", new_password: "le nouveau mot de passe", address: "l'adresse", reason: "le motif", rules: "les horaires" };
type Invalid = { loc: (string | number)[]; msg: string };
/** Ce qui ne va pas, et quoi faire. Un message écrit par le serveur (« Value error, … ») passe avant le nom du champ. */
function invalid(list: Invalid[]): string {
  const told = list.map((d) => /^Value error, (.+)/.exec(d.msg)?.[1]).filter((x): x is string => !!x);
  if (told.length) { const t = messageApi([...new Set(told)].join(". ")); return `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`; }
  const names = [...new Set(list.map((d) => FIELDS[String([...d.loc].reverse().find((x) => typeof x === "string"))]).filter(Boolean))];
  return names.length ? `Vérifiez ${names.join(" et ")}, puis réessayez.` : "Une information n'est pas remplie comme il faut. Vérifiez votre saisie, puis réessayez.";
}
export const NO_NETWORK = "Connexion impossible. Vérifiez votre réseau et réessayez.";
// Un autre onglet ouvert sur le même espace se met à jour dès que celui-ci enregistre quelque chose.
const QUIET = /^\/(onboarding|analytics|activity|assistant\/pilot|auth|support\/seen)/;
let others: BroadcastChannel | null = null;
const tell = (path: string) => { try { others ??= new BroadcastChannel("veanio"); if (!QUIET.test(path)) others.postMessage("fait"); } catch { /* navigateur ancien : l'écran se rafraîchit au retour */ } };

type Options = { method?: string; body?: unknown; headers?: Record<string, string>; form?: FormData };

/** Appel à l'API Veanio (même origine : /api, cookie de session HttpOnly). */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (DEMO) {
    const { demoApi } = await import("./demo/server");
    return (await demoApi(opts.method ?? "GET", path, opts.body, opts.form, opts.headers ?? {})) as T;
  }
  if (LANGUE !== "fr") headers["X-Veanio-Langue"] = LANGUE;   // le serveur répond dans la langue de l'écran
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: opts.method ?? "GET", headers, body, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "network", NO_NETWORK);
  }
  if (res.ok && (opts.method ?? "GET") !== "GET") tell(path);
  if (res.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("veanio:session"));   // la page reste ouverte, avec ce qui est écrit
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.detail;
    if (detail && typeof detail === "object" && !Array.isArray(detail)) {
      const { code, message, ...extra } = detail;
      throw new ApiError(res.status, code ?? "error", message ? messageApi(message) : "Une erreur est survenue.", extra);
    }
    if (Array.isArray(detail)) {
      throw new ApiError(res.status, "validation", invalid(detail as Invalid[]));
    }
    throw new ApiError(res.status, "error", "Une erreur est survenue. Réessayez dans un instant.");
  }
  return data as T;
}

export function errorMessage(e: unknown): string {
  return e instanceof ApiError ? e.message : "Une erreur inattendue est survenue.";
}
