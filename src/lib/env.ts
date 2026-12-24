/**
 * Les 4 variables publiques du site. Elles sont contrôlées par vite.config.ts
 * (démarrage et construction) : ici, on se contente de les lire.
 * Un secret ne doit JAMAIS commencer par VITE_ : il serait visible par tous.
 */
const sansBarreFinale = (url: string) => url.trim().replace(/\/+$/, "");

export const env = {
  supabaseUrl: sansBarreFinale(import.meta.env.VITE_SUPABASE_URL),
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY.trim(),
  siteUrl: sansBarreFinale(import.meta.env.VITE_SITE_URL),
  /** Vide = bouton « Payer avec Wave » masqué. */
  wavePaymentUrl: import.meta.env.VITE_WAVE_PAYMENT_URL?.trim() || null,
};
