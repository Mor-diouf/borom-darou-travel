/// <reference types="vite/client" />

/** Les seules variables visibles dans le site et l'application (toutes publiques). */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_SITE_URL: string;
  readonly VITE_WAVE_PAYMENT_URL?: string;
}
