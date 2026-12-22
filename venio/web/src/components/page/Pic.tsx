import type { Photo } from "@/lib/page-design";
import { withBase } from "@/lib/routes";

/** Photo déposée (identifiant) ou adresse complète (ancienne couverture, démonstration dans le navigateur). */
export const photoUrl = (slug: string, id: string, small = false) =>
  /^(data:|https?:|\/)/.test(id) ? id : withBase(`/api/public/${encodeURIComponent(slug)}/photos/${id}${small ? "-s" : ""}`);

export function Pic({ slug, photo, small, eager, className, sizes, alt }: { slug: string; photo: Photo; small?: boolean; eager?: boolean; className?: string; sizes?: string; alt?: string }) {
  const own = !/^(data:|https?:|\/)/.test(photo.id);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl(slug, photo.id, small)} alt={alt ?? photo.text ?? ""} className={className} style={{ objectPosition: `${photo.x ?? 50}% ${photo.y ?? 50}%` }}
      {...(own && !small ? { srcSet: `${photoUrl(slug, photo.id, true)} 720w, ${photoUrl(slug, photo.id)} 1800w`, sizes: sizes ?? "(min-width: 768px) 50vw, 100vw" } : {})}
      loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" draggable={false} />
  );
}
