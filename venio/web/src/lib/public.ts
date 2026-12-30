import type { Extra } from "./extras";
import type { Promo } from "./promotions";
import type { StoredDesign, TeamMember } from "./page-design";

export type PublicPageData = {
  language?: "fr" | "pt"; country?: "FR" | "PT";
  slug: string; name: string; vertical: string; timezone: string; accepting_bookings: boolean; external_booking?: { provider: string; url: string } | null;
  sales_demo?: boolean;
  directory?: { listed: boolean; postal_code: string | null; city: string | null; alternatives?: boolean } | null;
  branding: { primary_color?: string; accent_color?: string; logo_url?: string | null; cover_url?: string | null; show_prices?: boolean; page?: StoredDesign | null };
  team?: TeamMember[];
  address_after?: boolean;   // l'adresse part avec la confirmation
  profile: { tagline?: string; description?: string; phone?: string; email?: string; address?: string;
    service_area?: string; opening_hours?: string; reassurance?: string[] };
  services: { key: string; name: string; description: string | null; meeting_type: string; duration_min: number;
    price_display: string | null; price_cents?: number | null; price_from?: boolean; deposit_cents?: number | null; promo?: Promo | null; category?: string | null; extras?: Extra[] }[];
  flow: { version_id: string; intro?: string } | null;
  cancel_notice_min?: number;
  sms_reminders?: boolean; auto?: { reminder: boolean; review: boolean };
  rating?: { average: number; count: number } | null;
};
