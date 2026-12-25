/**
 * Formes des données renvoyées par les fonctions SQL publiques
 * (supabase/migrations/20261225100018_fn_public_etudiant.sql). Aucune donnée
 * personnelle d'un passager n'y figure.
 */
import type { Direction } from "./types";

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
  commitments_text: string | null;
  advantages_text: string | null;
  advantages_image_url: string | null;
  advantages_video_url: string | null;
  /** Paiement confirmé par Wave. Sinon, l'organisateur valide à la main. */
  wave_auto: boolean;
  /** Acompte par passager, pour qui ne paie pas tout de suite le tarif entier. */
  deposit_amount: number;
  /** Mode manuel : durée pendant laquelle une réservation non validée garde ses places. */
  booking_expiry_hours: number;
  max_seats_per_booker: number;
  gathering_hours: number;
  notice_hours: number;
  whatsapp_enabled: boolean;
}

/** Valeurs par défaut (identiques aux valeurs par défaut de la table). */
export const DEFAULT_SETTINGS: PublicSettings = {
  brand_name: "BROM DAROU TRAVEL",
  brand_suffix: "CARAVANE ETUDIANTES",
  tagline: "Réservez par université",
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
  commitments_text: null,
  advantages_text: null,
  advantages_image_url: null,
  advantages_video_url: null,
  wave_auto: false,
  deposit_amount: 1500,
  booking_expiry_hours: 4,
  max_seats_per_booker: 5,
  gathering_hours: 2,
  notice_hours: 12,
  whatsapp_enabled: false,
};

/** Nom complet affiché : « BROM DAROU TRAVEL / CARAVANE ETUDIANTES ». */
export function fullBrand(s: Pick<PublicSettings, "brand_name" | "brand_suffix">): string {
  return s.brand_suffix ? `${s.brand_name} / ${s.brand_suffix}` : s.brand_name;
}

/** Numéro du bouton WhatsApp : le numéro dédié, sinon le numéro d'appel. */
export function whatsappPhone(
  s: Pick<PublicSettings, "whatsapp_phone" | "contact_phone">,
): string | null {
  return s.whatsapp_phone ?? s.contact_phone;
}

/** get_public_universities() : une université et ses lignes. */
export interface PublicUniversity {
  /** Dans l'adresse : /universites/kolda */
  id: string;
  name: string;
  short_name: string;
  city: string;
  /** Faux : « indisponible pour l'instant ». */
  is_open: boolean;
  routes: PublicRoute[];
  /** Nombre de départs ouverts à la réservation. */
  open_trips: number;
}

export interface PublicRoute {
  id: string;
  /** Villes de l'aller, sans celle de l'université : ["Dakar", "Mbour"]. */
  cities: string[];
}

/** get_public_trips() : un départ dans la liste. */
export interface PublicTrip {
  id: string;
  bus_label: string;
  bus_number: number | null;
  university: Pick<PublicUniversity, "id" | "name" | "short_name">;
  route_id: string;
  direction: Direction;
  /** Villes dans l'ordre du voyage, université comprise : ["Dakar", "Mbour", "Kolda"]. */
  cities: string[];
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
  fare: number;
}

export interface PublicBoardingPoint {
  id: string;
  /**
   * Arrêt du point : on y monte à l'aller, on y descend au retour.
   * Vide : lieu de rendez-vous de l'université (retour).
   */
  stop_id: string | null;
  name: string;
  /** Vide : le tarif de l'arrêt. */
  fare: number | null;
  position: number;
}

/** get_public_trip() : la fiche d'un départ. */
export interface PublicTripDetail extends PublicTrip {
  is_open: boolean;
  stops: PublicStop[];
  boarding_points: PublicBoardingPoint[];
}

/** « Dakar → Mbour → Kolda » */
export function routeLabel(cities: string[]): string {
  return cities.join(" → ");
}

/** Les deux bouts du voyage : « Dakar → Kolda ». */
export function endsLabel(cities: string[]): string {
  return routeLabel([cities[0]!, cities.at(-1)!]);
}

export const DIRECTION_LABELS: Record<Direction, string> = {
  to_campus: "Aller",
  from_campus: "Retour",
};

/** Villes d'une ligne dans l'ordre du voyage, comme private.trip_cities. */
export function travelCities(cities: string[], campus: string, direction: Direction): string[] {
  const aller = [...cities, campus];
  return direction === "to_campus" ? aller : aller.reverse();
}
