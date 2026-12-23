import { ensureSnapshot } from "./build";

/** Construit une seule fois la base migrée, partagée par tous les fichiers de test SQL. */
export default async function setup(): Promise<void> {
  await ensureSnapshot();
}
