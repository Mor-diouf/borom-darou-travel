/** Petits gestes du navigateur : copier, enregistrer un fichier, tirer un identifiant. */

/** Copie un texte. Renvoie false si le navigateur refuse. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Page ouverte en http (essai sur un téléphone) : ancienne méthode.
    const zone = document.createElement("textarea");
    zone.value = text;
    zone.style.position = "fixed";
    zone.style.opacity = "0";
    document.body.append(zone);
    zone.select();
    const ok = document.execCommand("copy");
    zone.remove();
    return ok;
  }
}

/** Enregistre un fichier dans les téléchargements de l'appareil. */
export function saveFile(fichier: File): void {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(fichier);
  lien.download = fichier.name;
  lien.click();
  // Laisse au navigateur le temps de le copier.
  setTimeout(() => URL.revokeObjectURL(lien.href), 60_000);
}

/** Identifiant unique (crypto.randomUUID n'existe pas sur une page en http). */
export function uuid(): string {
  const o = crypto.getRandomValues(new Uint8Array(16));
  o[6] = (o[6]! & 0x0f) | 0x40;
  o[8] = (o[8]! & 0x3f) | 0x80;
  const hex = Array.from(o, (n) => n.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
