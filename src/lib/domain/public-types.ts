/**
 * Formes des données renvoyées par les fonctions SQL publiques
 * (supabase/migrations/20261224100009_lecture_publique.sql). Aucune donnée
 * personnelle d'un passager n'y figure.
 */
import type { Origin, PaymentMethod } from "./types";

/** get_public_settings() */
export interface PublicSettings {
  brand_name: string;
  brand_suffix: string;
  tagline: string;
  manager_last_name: string | null;
  manager_first_name: string | null;
  manager_role: string | null;
  manager_place: string | null;
  manager_occupation: string | null;
  manager_field: string | null;
  manager_residence: string | null;
  manager_city: string | null;
  manager_photo_path: string | null;
  photo_focus_y: number;
  photo_zoom: number;
  contact_phone: string | null;
  /** Vide : le bouton WhatsApp utilise contact_phone. */
  whatsapp_phone: string | null;
  whatsapp_group_url: string | null;
  meeting_point_maps_url: string | null;
  orange_money_number: string | null;
  mixx_number: string | null;
  commitments_text: string | null;
  advantages_text: string | null;
  advantages_image_url: string | null;
  advantages_video_url: string | null;
  deposit_amount: number;
  /** Durée pendant laquelle une réservation non validée garde ses places. */
  booking_expiry_hours: number;
  max_seats_per_booker: number;
  gathering_hours: number;
  notice_hours: number;
  whatsapp_enabled: boolean;
}

/** Valeurs par défaut (identiques aux valeurs par défaut de la table). */
export const DEFAULT_SETTINGS: PublicSettings = {
  brand_name: "BOROM DAROU TRAVEL",
  brand_suffix: "UASZ",
  tagline: "Caravanes étudiantes",
  manager_last_name: null,
  manager_first_name: null,
  manager_role: null,
  manager_place: null,
  manager_occupation: null,
  manager_field: null,
  manager_residence: null,
  manager_city: null,
  manager_photo_path: null,
  photo_focus_y: 35,
  photo_zoom: 1,
  contact_phone: null,
  whatsapp_phone: null,
  whatsapp_group_url: null,
  meeting_point_maps_url: null,
  orange_money_number: null,
  mixx_number: null,
  commitments_text: null,
  advantages_text: null,
  advantages_image_url: null,
  advantages_video_url: null,
  deposit_amount: 1500,
  booking_expiry_hours: 4,
  max_seats_per_booker: 5,
  gathering_hours: 2,
  notice_hours: 12,
  whatsapp_enabled: false,
};

/** Nom complet affiché : « BOROM DAROU TRAVEL / UASZ ». */
export function fullBrand(s: Pick<PublicSettings, "brand_name" | "brand_suffix">): string {
  return s.brand_suffix ? `${s.brand_name} / ${s.brand_suffix}` : s.brand_name;
}

/** Numéro du bouton WhatsApp : le numéro dédié, sinon le numéro d'appel. */
export function whatsappPhone(
  s: Pick<PublicSettings, "whatsapp_phone" | "contact_phone">,
): string | null {
  return s.whatsapp_phone ?? s.contact_phone;
}

/** get_public_trips() : un départ dans la liste. */
export interface PublicTrip {
  id: string;
  bus_label: string;
  bus_number: number | null;
  origin: Origin;
  departure_at: string;
  boarding_time: string;
  registration_closes_at: string;
  capacity: number;
  free_seats: number;
  min_fare: number | null;
}

export interface PublicStop {
  id: string;
  position: number;
  name: string;
  /** 0 = tarif à renseigner : arrêt non réservable. */
  fare: number;
}

export interface PublicBoardingPoint {
  id: string;
  /** Vide : lieu de départ commun (depuis Ziguinchor). */
  stop_id: string | null;
  name: string;
  position: number;
}

/** get_public_trip() : la fiche d'un départ. */
export interface PublicTripDetail extends PublicTrip {
  is_open: boolean;
  stops: PublicStop[];
  boarding_points: PublicBoardingPoint[];
}

/** Terminus : l'autre bout de la ligne. */
export function terminusOf(origin: Origin): Origin {
  return origin === "Dakar" ? "Ziguinchor" : "Dakar";
}

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  wave: "Wave",
  orange_money: "Orange Money",
  mixx: "Mixx by Yas",
};
