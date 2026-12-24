import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import type { PublicSettings } from "@/lib/domain/public-types";

import { BrandName } from "./brand-name";
import { TopNav, TopNavView } from "./nav";

/** En-tête marine à liseré orange (DESIGN §3.1), compact sur mobile. */
export function SiteHeader({ settings }: { settings: PublicSettings }) {
  return (
    <header className="border-b-[3px] border-orange-450 bg-navy-900 text-white print:hidden">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 md:py-3">
        <Link href="/" className="flex items-center gap-3">
          <span className="rounded-[10px] bg-white p-1">
            <Image
              src="/brand/logo.webp"
              alt=""
              width={72}
              height={46}
              priority
              className="h-9 w-auto md:h-[46px]"
            />
          </span>
          <span className="text-base md:text-lg">
            <BrandName settings={settings} />
          </span>
        </Link>
        <Suspense fallback={<TopNavView path={null} />}>
          <TopNav />
        </Suspense>
      </div>
    </header>
  );
}
