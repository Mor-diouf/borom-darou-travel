/** Sauvegarde du site : à refaire chaque semaine. */
export const BACKUP_DAYS = 7;

/** `derniere` : date de la dernière sauvegarde, ou null s'il n'y en a jamais eu. */
export function needsBackup(derniere: string | null, now: Date): boolean {
  return derniere === null || now.getTime() - Date.parse(derniere) > BACKUP_DAYS * 24 * 3_600_000;
}

/** « sauvegarde-brom-darou-2026-12-26.json » */
export function backupName(at: string): string {
  return `sauvegarde-brom-darou-${at.slice(0, 10)}.json`;
}
