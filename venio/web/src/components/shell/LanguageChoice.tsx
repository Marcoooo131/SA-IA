"use client";
import { choisirLangue } from "@/langues/espace";
import { LANGUE } from "@/langues/langue";
import { Field, Select } from "@/components/ui";

/** Langue des écrans, sur cet appareil. Les messages aux clients suivent toujours la langue de l'entreprise. */
export function LanguageChoice() {
  return (
    <Field className="mt-4" label="Langue des écrans" hint="Vos clients, eux, reçoivent toujours les messages dans la langue de votre entreprise.">
      <Select value={LANGUE} onChange={(e) => choisirLangue(e.target.value === "pt" ? "pt" : "fr")}><option value="fr">Français</option><option value="pt">Português</option></Select>
    </Field>
  );
}
