/**
 * Prépare des textes à coller sur le site de Supabase, quand la ligne de commande
 * n'a pas accès au projet :
 *
 *   npm run a-coller -- 21 notifications
 *
 *   21             la mise à jour n° 21 de la base → a-coller/base-21.sql
 *   notifications  la fonction en ligne, en un seul fichier → a-coller/notifications.txt
 *   sauvegarde.json  un fichier de Réglages → Sauvegarde, pour remettre les données
 *                    perdues → a-coller/restauration.sql (docs/SAUVEGARDES.md)
 *
 * Le dossier a-coller/ n'est pas dans Git : le vrai code reste dans supabase/.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const MIGRATIONS = "supabase/migrations/";

/** La mise à jour, avec les contrôles et la ligne d'historique que « db push » aurait ajoutés. */
function base(numero) {
  const fichiers = readdirSync(MIGRATIONS).sort();
  const rang = fichiers.findIndex((f) => f.slice(0, 14).endsWith(numero.padStart(4, "0")));
  if (rang < 1) throw new Error(`Mise à jour ${numero} introuvable.`);
  const version = fichiers[rang].slice(0, 14);
  const precedente = fichiers[rang - 1].slice(0, 14);
  const nom = fichiers[rang].slice(15, -4);

  return `begin;

do $controle$
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise exception 'Ce projet n''est pas celui du site : rien n''a été changé.';
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = '${version}') then
    raise exception 'Mise à jour déjà installée : rien à faire.';
  end if;
  if not exists (select 1 from supabase_migrations.schema_migrations where version = '${precedente}') then
    raise exception 'Il manque la mise à jour précédente (${precedente}) : rien n''a été changé.';
  end if;
end;
$controle$;

${readFileSync(MIGRATIONS + fichiers[rang], "utf8")}
-- Noté dans l'historique : « npm run db:push » ne la refera pas.
insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${nom}');

commit;

select 'Mise à jour ${numero} installée' as resultat;
`;
}

/** Remet les lignes absentes de la base, sans toucher aux autres. */
function restauration(chemin) {
  const contenu = JSON.stringify(JSON.parse(readFileSync(chemin, "utf8")));
  return `select private.restore_backup($sauvegarde$${contenu}$sauvegarde$::jsonb) as lignes_remises;\n`;
}

/** La fonction et tout ce qu'elle utilise, réunis dans un seul fichier. */
async function fonction(nom) {
  const { build } = await import("vite");
  const { output } = await build({
    configFile: false,
    logLevel: "warn",
    build: {
      ssr: `supabase/functions/${nom}/index.ts`,
      write: false,
      minify: false,
      target: "esnext",
    },
  });
  return `// @ts-nocheck
// Fonction « ${nom} », fabriquée par « npm run a-coller » : ne pas la modifier ici.
// Le vrai code, commenté, est dans supabase/functions/.
${output[0].code}`;
}

const demandes = process.argv.slice(2);
if (!demandes.length) throw new Error("Exemple : npm run a-coller -- 21 notifications");
mkdirSync("a-coller", { recursive: true });
for (const d of demandes) {
  const [fichier, texte] = /^\d+$/.test(d)
    ? [`a-coller/base-${d}.sql`, base(d)]
    : d.endsWith(".json")
      ? ["a-coller/restauration.sql", restauration(d)]
      : [`a-coller/${d}.txt`, await fonction(d)];
  writeFileSync(fichier, texte);
  console.log(`${fichier} (${texte.split("\n").length} lignes)`);
}
