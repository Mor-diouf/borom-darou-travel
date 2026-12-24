import { Link } from "react-router";

import type { PublicSettings } from "@/lib/domain/public-types";

import { BrandName } from "./brand-name";
import { TopNav } from "./nav";

/** En-tête marine à liseré orange (DESIGN §3.1), compact sur mobile. */
export function SiteHeader({ settings }: { settings: PublicSettings }) {
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-orange-450 bg-navy-900 pt-(--safe-top) text-white print:hidden">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2 md:py-2.5">
        <Link to="/" className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 rounded-[10px] bg-white p-1">
            <img
              src="/brand/logo.webp"
              alt=""
              width={72}
              height={46}
              className="h-9 w-auto md:h-[46px]"
            />
          </span>
          <span className="min-w-0 text-base md:text-lg">
            <BrandName settings={settings} />
          </span>
        </Link>
        <TopNav />
      </div>
    </header>
  );
}
