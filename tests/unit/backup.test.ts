import { expect, it } from "vitest";

import { backupName, needsBackup } from "@/lib/domain/backup";

it("une sauvegarde est à refaire au bout d'une semaine", () => {
  const now = new Date("2026-12-26T10:00:00Z");
  expect(needsBackup(null, now)).toBe(true);
  expect(needsBackup("2026-12-19T10:00:00Z", now)).toBe(false);
  expect(needsBackup("2026-12-19T09:59:00Z", now)).toBe(true);
});

it("le fichier porte sa date", () => {
  expect(backupName("2026-12-26T10:00:00+00:00")).toBe("sauvegarde-brom-darou-2026-12-26.json");
});
