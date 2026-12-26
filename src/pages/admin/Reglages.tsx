import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Camera,
  ChevronRight,
  ExternalLink,
  HardDriveDownload,
  History,
  GraduationCap,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";

import { ActionError, PageHead } from "@/components/admin/parts";
import { WaveAccount } from "@/components/admin/wave-account";
import { Button } from "@/components/ui/button";
import { Card, SectionTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Loaded } from "@/components/ui/loaded";
import { Notice } from "@/components/ui/notice";
import { useAdmin, useAdminAction, useAdminSettings } from "@/hooks/useAdmin";
import { managerPhotoUrl } from "@/hooks/useSettings";
import { uuid } from "@/lib/browser";
import type { AdminProfile } from "@/lib/domain/admin-types";
import type { PublicSettings } from "@/lib/domain/public-types";
import {
  SECTIONS,
  settingError,
  settingValue,
  type AdminSettings,
} from "@/lib/domain/settings-form";
import { adminRpc, lire } from "@/lib/rpc";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

/** Sommaire des réglages, compte connecté et équipe. */
export function Reglages() {
  const { isOwner, display_name } = useAdmin();
  const equipe = useQuery({
    queryKey: ["admin", "equipe"],
    queryFn: () =>
      lire<AdminProfile[]>(supabase.from("admins").select().order("role").order("display_name")),
  });
  return (
    <>
      <PageHead title="Réglages" />
      <nav
        aria-label="Réglages"
        className="divide-y divide-[#e6eef6] overflow-hidden rounded-[20px] bg-white shadow-card"
      >
        <Ligne
          to="/admin/reglages/notifications"
          icon={<Bell aria-hidden />}
          title="Notifications"
          text={isOwner ? "Sur cet appareil, et par WhatsApp" : "Être prévenu sur cet appareil"}
        />
        {isOwner && (
          <>
            <Ligne
              to="/admin/universites"
              icon={<GraduationCap aria-hidden />}
              title="Universités"
              text="Ouvrir ou fermer, rendez-vous au retour"
            />
            {Object.entries(SECTIONS).map(([cle, s]) => (
              <Ligne key={cle} to={`/admin/reglages/${cle}`} title={s.title} text={s.text} />
            ))}
            <Ligne
              to="/admin/reglages/sauvegarde"
              icon={<HardDriveDownload aria-hidden />}
              title="Sauvegarde"
              text="Garder une copie de toutes les données"
            />
            <Ligne
              to="/admin/reglages/journal"
              icon={<History aria-hidden />}
              title="Journal"
              text="Qui a fait quoi, et quand"
            />
          </>
        )}
      </nav>
      {!isOwner && <Notice tone="info">Les autres réglages sont réservés au responsable.</Notice>}
      <Card className="space-y-3">
        <SectionTitle>L&apos;équipe</SectionTitle>
        <Loaded query={equipe}>
          {(membres) => (
            <ul className="divide-y divide-[#e6eef6]">
              {membres.map((m) => (
                <li key={m.user_id} className="flex justify-between gap-3 py-2.5">
                  <span className="min-w-0 font-semibold wrap-anywhere">
                    {m.display_name}
                    {m.display_name === display_name && " (vous)"}
                  </span>
                  <span className="text-muted-foreground">
                    {m.is_active ? (m.role === "owner" ? "Responsable" : "Agent") : "Désactivé"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Loaded>
      </Card>
      <Link to="/" className="flex min-h-12 items-center gap-2 font-semibold text-sky-700">
        <ExternalLink aria-hidden className="size-5" /> Voir le site
      </Link>
    </>
  );
}

function Ligne(p: { to: string; icon?: ReactNode; title: string; text: string }) {
  return (
    <Link
      to={p.to}
      className="flex min-h-16 items-center gap-3 px-5 py-3 hover:bg-sky-50 [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-orange-700"
    >
      {p.icon}
      <span className="min-w-0 flex-1 leading-snug">
        <strong className="block">{p.title}</strong>
        <span className="text-sm text-muted-foreground">{p.text}</span>
      </span>
      <ChevronRight aria-hidden />
    </Link>
  );
}

/** Une page de réglages, d'après la liste de champs de settings-form.ts. */
export function ReglagesSection() {
  const { section = "" } = useParams();
  const { isOwner } = useAdmin();
  const definition = SECTIONS[section];
  const query = useAdminSettings();
  if (!definition || !isOwner) {
    return <Notice tone="warning">Cette page est introuvable.</Notice>;
  }
  return (
    <>
      <PageHead title={definition.title} />
      <Loaded query={query}>
        {(reglages) => (
          <>
            {section === "responsable" && <Photo reglages={reglages} />}
            {section === "paiement" && (
              <WaveAccount auto={reglages.wave_auto} link={reglages.wave_link} />
            )}
            <Formulaire key={section} section={section} reglages={reglages} />
          </>
        )}
      </Loaded>
    </>
  );
}

function Formulaire({ section, reglages }: { section: string; reglages: AdminSettings }) {
  const { fields } = SECTIONS[section]!;
  const [saisie, setSaisie] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, String(reglages[f.key] ?? "")])),
  );
  const [verifier, setVerifier] = useState(false);
  const enregistrer = useAdminAction(
    () =>
      adminRpc("admin_update_settings", {
        p_payload: Object.fromEntries(fields.map((f) => [f.key, settingValue(f, saisie[f.key]!)])),
      }),
    { message: "Réglages enregistrés" },
  );
  return (
    <Card>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setVerifier(true);
          if (fields.every((f) => !settingError(f, saisie[f.key]!))) enregistrer.mutate();
        }}
      >
        {fields.map((f) => {
          const erreur = verifier ? settingError(f, saisie[f.key]!) : null;
          const commun = {
            value: saisie[f.key]!,
            "aria-invalid": Boolean(erreur),
            onChange: (e: { target: { value: string } }) =>
              setSaisie({ ...saisie, [f.key]: e.target.value }),
          };
          return (
            <Field key={f.key} label={f.label} hint={f.hint} error={erreur}>
              {f.kind === "area" ? (
                <textarea
                  rows={6}
                  maxLength={f.max}
                  className="block w-full rounded-xl border border-input bg-white p-3.5"
                  {...commun}
                />
              ) : (
                <Input
                  type={
                    f.kind === "phone" ? "tel" : ["url", "wave"].includes(f.kind) ? "url" : "text"
                  }
                  inputMode={f.kind === "number" ? "numeric" : undefined}
                  maxLength={f.kind === "text" ? f.max : 500}
                  {...commun}
                />
              )}
            </Field>
          );
        })}
        <ActionError error={enregistrer.error} />
        <Button type="submit" size="lg" className="max-sm:w-full" disabled={enregistrer.isPending}>
          {enregistrer.isPending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </form>
    </Card>
  );
}

/** Réduit une photo de téléphone (plusieurs Mo) à 900 px, avant l'envoi. */
async function reduire(fichier: File): Promise<Blob> {
  const image = await createImageBitmap(fichier);
  const echelle = Math.min(1, 900 / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  toile.getContext("2d")!.drawImage(image, 0, 0, toile.width, toile.height);
  return new Promise((ok, echec) =>
    toile.toBlob((b) => (b ? ok(b) : echec(new Error("Photo illisible."))), "image/jpeg", 0.85),
  );
}

function Photo({ reglages }: { reglages: PublicSettings }) {
  const [cadrage, setCadrage] = useState({
    photo_focus_y: reglages.photo_focus_y,
    photo_zoom: Number(reglages.photo_zoom),
  });
  const envoyer = useAdminAction(
    async (fichier: File) => {
      const photo = await reduire(fichier).catch(() => {
        throw new Error("Cette photo ne peut pas être lue. Choisissez une image JPEG ou PNG.");
      });
      const dossier = supabase.storage.from("public-assets");
      const chemin = `responsable/${uuid()}.jpg`;
      const { error } = await dossier.upload(chemin, photo, { contentType: "image/jpeg" });
      if (error) throw new Error("La photo n'a pas pu être envoyée. Réessayez.");
      await adminRpc("admin_update_settings", { p_payload: { manager_photo_path: chemin } });
      // L'ancienne photo ne sert plus ; un échec ici est sans conséquence.
      if (reglages.manager_photo_path) await dossier.remove([reglages.manager_photo_path]);
    },
    { message: "Photo enregistrée" },
  );
  const cadrer = useAdminAction(() => adminRpc("admin_update_settings", { p_payload: cadrage }), {
    message: "Cadrage enregistré",
  });
  return (
    <Card className="grid gap-5 sm:grid-cols-[180px_1fr] sm:items-center">
      <div className="mx-auto aspect-[3/4] w-44 overflow-hidden rounded-[10px] border-2 border-orange-450">
        <img
          src={managerPhotoUrl(reglages)}
          alt="Photo du responsable"
          className="size-full object-cover"
          style={{
            objectPosition: `50% ${cadrage.photo_focus_y}%`,
            transform: `scale(${cadrage.photo_zoom})`,
          }}
        />
      </div>
      <div className="space-y-4">
        <label
          className={cn(
            "flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-navy-900 px-5 font-bold text-white",
            envoyer.isPending && "pointer-events-none opacity-60",
          )}
        >
          <Camera aria-hidden className="size-5" />
          {envoyer.isPending ? "Envoi…" : "Choisir une photo"}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const fichier = e.target.files?.[0];
              if (fichier) envoyer.mutate(fichier);
              e.target.value = "";
            }}
          />
        </label>
        <Field label="Hauteur du visage">
          <input
            type="range"
            min={0}
            max={100}
            value={cadrage.photo_focus_y}
            onChange={(e) => setCadrage({ ...cadrage, photo_focus_y: Number(e.target.value) })}
            className="h-11 w-full accent-orange-450"
          />
        </Field>
        <Field label="Zoom">
          <input
            type="range"
            min={1}
            max={2}
            step={0.05}
            value={cadrage.photo_zoom}
            onChange={(e) => setCadrage({ ...cadrage, photo_zoom: Number(e.target.value) })}
            className="h-11 w-full accent-orange-450"
          />
        </Field>
        <ActionError error={envoyer.error ?? cadrer.error} />
        <Button variant="outline" block disabled={cadrer.isPending} onClick={() => cadrer.mutate()}>
          Enregistrer le cadrage
        </Button>
      </div>
    </Card>
  );
}
