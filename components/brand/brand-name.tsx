import type { PublicSettings } from "@/lib/domain/public-types";

/** « BOROM DAROU TRAVEL / UASZ » : le dernier mot du nom en orange (DESIGN §3.1). */
export function BrandName({
  settings,
  withTagline = true,
}: {
  settings: Pick<PublicSettings, "brand_name" | "brand_suffix" | "tagline">;
  withTagline?: boolean;
}) {
  const mots = settings.brand_name.trim().split(/\s+/);
  const dernier = mots.length > 1 ? mots.pop() : null;
  return (
    <span className="leading-tight">
      <span className="font-extrabold tracking-tight">
        {mots.join(" ")}
        {dernier && (
          <>
            {" "}
            <span className="text-[#ff8b40]">{dernier}</span>
          </>
        )}
        {settings.brand_suffix && (
          <span className="font-semibold text-white/80"> / {settings.brand_suffix}</span>
        )}
      </span>
      {withTagline && settings.tagline && (
        <span className="block text-sm font-medium text-white/80">{settings.tagline}</span>
      )}
    </span>
  );
}
