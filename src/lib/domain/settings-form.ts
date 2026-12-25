/**
 * Champs des pages de réglages. Ajouter un réglage = ajouter une ligne ici
 * (la colonne doit exister dans public_settings et dans admin_update_settings).
 */
import { isValidPhone, normalizePhone } from "./identity";
import type { PublicSettings } from "./public-types";

/** Ce que l'équipe lit en plus : le lien Wave n'est pas public. */
export interface AdminSettings extends PublicSettings {
  wave_link: string | null;
}

type Kind = "text" | "phone" | "url" | "wave" | "number" | "area";

export interface SettingField {
  key: keyof AdminSettings;
  label: string;
  kind: Kind;
  hint?: string;
  max?: number;
  min?: number;
  required?: boolean;
}

export const SECTIONS: Record<string, { title: string; text: string; fields: SettingField[] }> = {
  contacts: {
    title: "Contacts",
    text: "Boutons Appeler et WhatsApp, groupe, point de rencontre",
    fields: [
      { key: "contact_phone", label: "Téléphone (bouton Appeler)", kind: "phone" },
      {
        key: "whatsapp_phone",
        label: "WhatsApp",
        kind: "phone",
        hint: "Vide : le numéro d'appel est utilisé.",
      },
      { key: "whatsapp_group_url", label: "Lien du groupe WhatsApp", kind: "url" },
      {
        key: "meeting_point_maps_url",
        label: "Lien Google Maps du point de rencontre",
        kind: "url",
      },
    ],
  },
  paiement: {
    title: "Paiement et réservation",
    text: "Lien et compte Wave, acompte, délais",
    fields: [
      {
        key: "wave_link",
        label: "Mon lien de paiement Wave",
        kind: "wave",
        hint: "Un seul lien pour toutes les caravanes. Le site écrit lui-même le montant à la fin.",
      },
      {
        key: "deposit_amount",
        label: "Acompte par passager (F CFA)",
        kind: "number",
        min: 100,
        max: 100_000,
        hint: "L'étudiant choisit de payer cet acompte ou tout le tarif. Les réservations déjà faites ne changent pas.",
      },
      {
        key: "booking_expiry_hours",
        label: "Délai de validation (heures)",
        kind: "number",
        min: 1,
        max: 72,
        hint: "Paiement manuel seulement. Sans validation, la place est libérée après ce délai.",
      },
      {
        key: "gathering_hours",
        label: "Rassemblement avant le départ (heures)",
        kind: "number",
        min: 0,
        max: 24,
      },
      {
        key: "notice_hours",
        label: "Prévenir avant le départ en cas d'absence (heures)",
        kind: "number",
        min: 0,
        max: 72,
      },
    ],
  },
  responsable: {
    title: "Le responsable",
    text: "Photo et identité affichées sur le site",
    fields: [
      { key: "manager_first_name", label: "Prénom", kind: "text", max: 60 },
      { key: "manager_last_name", label: "Nom", kind: "text", max: 60 },
      { key: "manager_role", label: "Fonction", kind: "text", max: 120 },
      { key: "manager_place", label: "Lieu", kind: "text", max: 120 },
      { key: "manager_occupation", label: "Métier", kind: "text", max: 120 },
      { key: "manager_field", label: "Filière", kind: "text", max: 120 },
      { key: "manager_residence", label: "Résidence", kind: "text", max: 120 },
      { key: "manager_city", label: "Ville", kind: "text", max: 60 },
    ],
  },
  textes: {
    title: "Nom et textes du site",
    text: "Marque, engagements, avantages, vidéo",
    fields: [
      { key: "brand_name", label: "Nom", kind: "text", max: 60, required: true },
      { key: "brand_suffix", label: "Complément du nom", kind: "text", max: 30 },
      { key: "tagline", label: "Phrase d'accueil", kind: "text", max: 80 },
      {
        key: "commitments_text",
        label: "Engagements",
        kind: "area",
        max: 4000,
        hint: "Vide : le texte prévu dans l'application.",
      },
      { key: "advantages_text", label: "Avantages", kind: "area", max: 4000 },
      { key: "advantages_image_url", label: "Lien d'une image", kind: "url" },
      { key: "advantages_video_url", label: "Lien d'une vidéo", kind: "url" },
    ],
  },
};

/** Ces deux textes ne peuvent pas être « vides » dans la base : ils valent "". */
const JAMAIS_NULL: SettingField["key"][] = ["brand_name", "brand_suffix", "tagline"];

/** Même règle que la colonne public_settings.wave_link. */
const LIEN_WAVE = /^https:\/\/pay\.wave\.com\/[A-Za-z0-9/_-]{1,200}$/;

/** Lien collé avec un montant (« …?amount=8000 ») : on garde le lien seul. */
const waveLinkOnly = (v: string) => v.split("?")[0]!;

export function settingError(f: SettingField, saisie: string): string | null {
  const v = saisie.trim();
  if (!v) return f.required || f.kind === "number" ? "À remplir." : null;
  if (f.kind === "phone" && !isValidPhone(normalizePhone(v))) {
    return "Saisissez un numéro à 9 chiffres.";
  }
  if (f.kind === "url" && !/^https:\/\/\S+$/.test(v)) return "Le lien doit commencer par https://";
  if (f.kind === "wave" && !LIEN_WAVE.test(waveLinkOnly(v))) {
    return "Collez votre lien Wave. Il commence par https://pay.wave.com/";
  }
  if (f.kind === "number") {
    const n = Number(v);
    if (!Number.isInteger(n) || n < (f.min ?? 0) || n > (f.max ?? Infinity)) {
      return `Entre ${f.min} et ${f.max?.toLocaleString("fr-FR")}.`;
    }
  }
  return null;
}

/** Valeur envoyée à la base. */
export function settingValue(f: SettingField, saisie: string): string | number | null {
  const v = saisie.trim();
  if (f.kind === "number") return Number(v);
  if (!v) return JAMAIS_NULL.includes(f.key) ? "" : null;
  if (f.kind === "wave") return waveLinkOnly(v);
  return f.kind === "phone" ? normalizePhone(v) : v;
}
