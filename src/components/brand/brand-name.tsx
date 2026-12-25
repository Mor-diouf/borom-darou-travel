import type { PublicSettings } from "@/lib/domain/public-types";

/**
 * « BROM DAROU TRAVEL / CARAVANE ETUDIANTES » : le dernier mot du nom en orange,
 * le complément sur une deuxième ligne pour tenir sur un petit téléphone.
 */
export function BrandName({
  settings,
}: {
  settings: Pick<PublicSettings, "brand_name" | "brand_suffix">;
}) {
  const mots = settings.brand_name.trim().split(/\s+/);
  const dernier = mots.length > 1 ? mots.pop() : null;
  return (
    <span className="block leading-tight">
      <span className="block font-extrabold tracking-tight">
        {mots.join(" ")}
        {dernier && (
          <>
            {" "}
            <span className="text-[#ff8b40]">{dernier}</span>
          </>
        )}
      </span>
      {settings.brand_suffix && (
        <span className="block text-[.78em] font-semibold tracking-wide text-white/85">
          <span className="sr-only"> / </span>
          {settings.brand_suffix}
        </span>
      )}
    </span>
  );
}
