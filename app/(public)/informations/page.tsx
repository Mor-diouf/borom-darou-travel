import { MapPinned, MessageCircle, Phone, Users } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";

import { formatPhone, telUrl, whatsappUrl } from "@/lib/domain/identity";
import { fullBrand } from "@/lib/domain/public-types";
import { getPublicSettings, managerPhotoUrl } from "@/lib/server/data/public";

export const metadata: Metadata = { title: "Le responsable" };

/** Fiche du responsable (DESIGN §3.7) : tout vient des réglages, rien n'est écrit en dur. */
export default async function ResponsablePage() {
  const s = await getPublicSettings();
  const nom = [s.manager_first_name, s.manager_last_name].filter(Boolean).join(" ");
  const champs = [
    ["Nom", s.manager_last_name],
    ["Prénom", s.manager_first_name],
    ["Fonction", s.manager_role],
    ["Lieu", s.manager_place],
    ["Métier", s.manager_occupation],
    ["Filière", s.manager_field],
  ].filter((c): c is [string, string] => Boolean(c[1]));
  const residence = [s.manager_residence, s.manager_city].filter(Boolean).join(" · ");
  const photo = managerPhotoUrl(s);

  return (
    <section className="animate-rise overflow-hidden rounded-[18px] bg-[#0b2341] text-white shadow-sm">
      <div className="grid gap-6 p-6 md:grid-cols-[220px_1fr] md:p-8">
        <div className="mx-auto aspect-[3/4] w-48 overflow-hidden rounded-[10px] border-2 border-orange-450 md:w-full">
          <Image
            src={photo}
            alt={nom ? `Portrait de ${nom}` : "Portrait du responsable"}
            width={300}
            height={400}
            className="size-full object-cover"
            style={{
              objectPosition: `50% ${s.photo_focus_y}%`,
              transform: `scale(${s.photo_zoom})`,
            }}
            unoptimized={photo.startsWith("http")}
          />
        </div>
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold tracking-[.15em] text-[#ff9137] uppercase">
              {fullBrand(s)}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight md:text-3xl">
              Identification du responsable
            </h1>
          </div>
          {champs.length > 0 ? (
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {champs.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm font-semibold text-[#ff9137]">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-white/80">
              Les informations du responsable seront bientôt publiées.
            </p>
          )}
          {residence && <p className="text-white/85">Résidence · {residence}</p>}

          <div className="flex flex-wrap gap-2 pt-2">
            {s.contact_phone && (
              <>
                <a
                  href={telUrl(s.contact_phone)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-450 px-5 font-bold text-navy-900"
                >
                  <Phone aria-hidden className="size-5" /> Appeler · {formatPhone(s.contact_phone)}
                </a>
                <a
                  href={whatsappUrl(
                    s.contact_phone,
                    `Bonjour${s.manager_last_name ? `, Monsieur ${s.manager_last_name}` : ""}. Je souhaite obtenir des renseignements sur les caravanes de ${fullBrand(s)}.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 font-bold text-navy-900"
                >
                  <MessageCircle aria-hidden className="size-5" /> WhatsApp
                </a>
              </>
            )}
            {s.whatsapp_group_url && (
              <a
                href={s.whatsapp_group_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-white/40 px-5 font-bold"
              >
                <Users aria-hidden className="size-5" /> Rejoindre le groupe WhatsApp
              </a>
            )}
            {s.meeting_point_maps_url && (
              <a
                href={s.meeting_point_maps_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-white/40 px-5 font-bold"
              >
                <MapPinned aria-hidden className="size-5" /> Point de rencontre
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
