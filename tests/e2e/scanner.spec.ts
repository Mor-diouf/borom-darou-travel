/** Contrôle des billets, avec une fausse caméra qui montre un vrai QR code. */
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, test } from "@playwright/test";
import { encode } from "uqr";

import { connecter, dans, fauxAdmin, NOM, PASSAGER } from "./faux-admin";
import { ALLER } from "./faux-supabase";

const JETON = "BDT:00000000-0000-4000-8000-000000000300";
const VIDEO = join(tmpdir(), "bdt-camera-billet.y4m");
filmer(JETON, VIDEO);

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${VIDEO}`,
    ],
  },
});

/** Écrit un film d'une image : le QR code au milieu d'un fond gris, comme sur un téléphone. */
function filmer(texte: string, fichier: string) {
  const [l, h] = [640, 480];
  const { data, size } = encode(texte, { ecc: "M", border: 2 });
  const carre = Math.floor(280 / size);
  const [x0, y0] = [(l - size * carre) >> 1, (h - size * carre) >> 1];
  const gris = Buffer.alloc(l * h, 150);
  data.forEach((ligne, j) =>
    ligne.forEach((noir, i) => {
      for (let y = 0; y < carre; y++) {
        const debut = (y0 + j * carre + y) * l + x0 + i * carre;
        gris.fill(noir ? 40 : 230, debut, debut + carre);
      }
    }),
  );
  const image = [Buffer.from("FRAME\n"), gris, Buffer.alloc((l * h) / 2, 128)];
  writeFileSync(
    fichier,
    Buffer.concat([
      Buffer.from(`YUV4MPEG2 W${l} H${h} F10:1 Ip A1:1 C420jpeg\n`),
      ...image,
      ...image,
    ]),
  );
}

const BILLET = {
  result: "valid",
  passenger_id: "p1",
  full_name: NOM,
  phone: "771234567",
  boarded_at: null,
  remaining: 7000,
  stop: "Mbour",
  boarding_point: "Pamecas",
  trip_id: ALLER.id,
  bus_label: ALLER.bus_label,
  cities: ALLER.cities,
  departure_at: ALLER.departure_at,
};

test("un billet valide : le passager monte, puis la caméra reprend", async ({ page }) => {
  const { faux, etat } = await fauxAdmin(page);
  etat.billet = BILLET;
  await connecter(page);
  await page.getByRole("link", { name: "Scanner" }).filter({ visible: true }).click();

  await expect(page.getByRole("heading", { name: "Billet valide" })).toBeVisible();
  await expect(page.getByText(NOM)).toBeVisible();
  await expect(page.getByText("Mbour · Pamecas")).toBeVisible();
  await expect(page.getByText(/Reste à encaisser : 7\s000\sF/)).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_check_ticket")![1]).toEqual({
    p_token: JETON,
    p_trip_id: ALLER.id,
  });

  await page.getByRole("button", { name: "Faire monter", exact: true }).click();
  await expect(page.getByText(`${NOM} : à bord`)).toBeVisible();
  expect(faux.appels.find(([f]) => f === "admin_board_passenger")![1]).toEqual({
    p_passenger_id: "p1",
  });
  // Le même billet est encore devant la caméra : il n'est pas relu tout de suite.
  await expect(page.getByLabel("Caméra")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByLabel("Caméra")).toBeVisible();
});

test("les refus sont expliqués", async ({ page }) => {
  const { faux, etat } = await fauxAdmin(page);
  etat.billet = { ...BILLET, result: "already_boarded", boarded_at: ALLER.departure_at };
  await connecter(page);
  await page.goto("/admin/scanner");
  await expect(page.getByRole("heading", { name: "Déjà à bord" })).toBeVisible();
  await expect(page.getByText(/Montée notée à 16\sh\s00/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Faire monter", exact: true })).toHaveCount(0);

  for (const [result, titre] of [
    ["other_bus", "Autre bus"],
    ["not_confirmed", "Billet non validé"],
    ["cancelled", "Billet annulé"],
    ["unknown", "Billet inconnu"],
  ]) {
    etat.billet = result === "unknown" ? { result } : { ...BILLET, result };
    await page.reload();
    await expect(page.getByRole("heading", { name: titre })).toBeVisible();
    await expect(page.getByRole("button", { name: "Faire monter", exact: true })).toHaveCount(0);
  }
  expect(faux.appels.filter(([f]) => f === "admin_board_passenger")).toEqual([]);
});

test("billet illisible : la montée se note sur la fiche, le jour du départ", async ({ page }) => {
  const { faux, etat } = await fauxAdmin(page);
  await connecter(page);
  etat.passager = { ...PASSAGER, status: "confirmed", remaining: 0, paid_amount: 8500 };
  await page.goto("/admin/passagers?passager=p1");
  await expect(page.getByRole("button", { name: "Corriger la fiche" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Noter la montée dans le bus" })).toHaveCount(0);

  etat.passager = { ...etat.passager, departure_at: dans(3) };
  await page.reload();
  await page.getByRole("button", { name: "Noter la montée dans le bus" }).click();
  await expect(page.getByText(`${NOM} : à bord`)).toBeVisible();
  expect(faux.appels.some(([f]) => f === "admin_board_passenger")).toBe(true);
});
