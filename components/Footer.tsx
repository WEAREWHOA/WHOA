import Link from "next/link";

import FooterSignup from "@/components/newsletter/FooterSignup";
import { WHOA_CARD_IS_LIVE } from "@/lib/whoaCardLaunch";

export default function Footer() {
  return (
    <footer className="site-foot">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-6">
          <div className="font-display text-xl tracking-wide">
            WHOA<span className="text-flame">.</span>
          </div>
          <FooterSignup />
        </div>

        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted lg:justify-end">
          <Link href="/about" className="transition-colors hover:text-foreground">
            About
          </Link>
          {/* The shop before the locator. It is the one people search
              by name, and a link on every page is what keeps it shallow
              in the crawl and ahead of the directory listings that
              currently rank for it. */}
          <Link href="/whoadega" className="transition-colors hover:text-foreground">
            WHOADEGA
          </Link>
          <Link href="/stores" className="transition-colors hover:text-foreground">
            Locations
          </Link>
          <Link href="/whoa-map" className="transition-colors hover:text-foreground">
            WHOA Map
          </Link>
          {/* Not until it is on sale. See lib/whoaCardLaunch.ts. */}
          {WHOA_CARD_IS_LIVE && (
            <Link href="/whoa-card" className="transition-colors hover:text-foreground">
              WHOA Card
            </Link>
          )}
          <Link href="/whoakemon" className="transition-colors hover:text-foreground">
            WHOAkémon
          </Link>
          {/* The blog lives here rather than in the main nav.
              Architecturally it is the only placement that works: the
              footer is on every page, so /blog is one click from
              anywhere, which is what keeps posts shallow in the crawl.
              Linked from nowhere it was an orphan, reachable only by the
              sitemap, which gets a page crawled but passes it almost no
              internal weight. */}
          <Link href="/blog" className="transition-colors hover:text-foreground">
            Blog
          </Link>
          <Link href="/contact" className="transition-colors hover:text-foreground">
            Contact
          </Link>
          <Link href="/faq" className="transition-colors hover:text-foreground">
            FAQ
          </Link>
          <Link href="/shipping-policy" className="transition-colors hover:text-foreground">
            Shipping
          </Link>
          <Link href="/return-policy" className="transition-colors hover:text-foreground">
            Returns
          </Link>
          <Link href="/privacy-policy" className="transition-colors hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms-of-service" className="transition-colors hover:text-foreground">
            Terms
          </Link>
          <Link href="/join" className="transition-colors hover:text-foreground">
            Apply
          </Link>
          {/* Staff only, and PIN-gated, but in the footer because that
              is the one place reachable from any page without putting
              a register link in the shopper's navigation. It opens the
              draft (showcase data, nothing real); the live register is
              at /pos and is not linked from anywhere. */}
          <Link
            href="/pos/draft"
            rel="nofollow"
            className="transition-colors hover:text-foreground"
            title="Staff register · PIN required"
          >
            POS
          </Link>
          {/* Site Concept is still live at /site-concept for anyone with
              the link — it's just not something the footer offers a
              shopper. The Oasis catalogue has been taken down entirely. */}
        </nav>
      </div>
      <div className="border-t border-border py-4 text-center text-xs text-muted">
        © {new Date().getFullYear()} WHOA. All rights reserved.
      </div>
    </footer>
  );
}
