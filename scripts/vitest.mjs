// Lance Vitest depuis le chemin exact du dossier.
// Sous Windows, un terminal ouvert dans « c:\… » au lieu de « C:\… » (c'est
// souvent le cas dans VS Code) fait charger Vitest deux fois : tous les tests
// échouent avec « Cannot read properties of undefined (reading 'config') ».
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";

const dossier = realpathSync.native(process.cwd());
const vitest = join(dossier, "node_modules", "vitest", "vitest.mjs");
const { status } = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], {
  cwd: dossier,
  stdio: "inherit",
});
process.exit(status ?? 1);
