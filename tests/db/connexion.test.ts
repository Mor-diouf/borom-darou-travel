// Premier test de base : les migrations sont appliquées au projet de test et
// la sécurité de base est en place. Les fonctions métier arrivent en Phase 3.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { persistSession: false },
});
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

describe("projet Supabase de test", () => {
  it("contient les données de référence (migration 0009)", async () => {
    const { data, error } = await service.from("route_template_stops").select("origin");
    expect(error).toBeNull();
    expect(data).toHaveLength(32);
  });

  it("n'expose aucune table au public", async () => {
    for (const table of ["trips", "passengers", "bookings", "payments", "public_settings"]) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      // Selon la version de PostgREST : refus explicite, ou aucune ligne visible.
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
  });

  it("refuse toute écriture directe du public", async () => {
    const { error } = await anon.from("ratings").insert({ voter_hash: "test", score: 5 });
    expect(error).not.toBeNull();
  });
});
