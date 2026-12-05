import type { Metadata, Viewport } from "next";
import { GoogleAnalytics } from "@next/third-parties/google";
import { Bebas_Neue, Inter, Geist_Mono } from "next/font/google";
import { ORGANIZATION_JSON_LD } from "@/lib/organization";
import PageViewTracker from "@/components/analytics/PageViewTracker";
import SiteChrome from "@/components/SiteChrome";
import { CartProvider } from "@/components/cart/CartProvider";
import { SITE_URL } from "@/lib/site";
import Clarity from "@/components/analytics/Clarity";
import { CLARITY_PROJECT_ID, GA_MEASUREMENT_ID } from "@/lib/analytics";
import "./globals.css";

const bebas = Bebas_Neue({
  variable: "--font-bebas",
  subsets: ["latin"],
  weight: "400",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const DESCRIPTION =
  "Shop WHOA, and share it — join the ambassador program, give your people 15% off, and earn 10% commission on every sale.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    template: "%s | WHOA",
    default: "WHOA",
  },
  description: DESCRIPTION,
  // Deliberately only the two fields that are true of every page.
  //
  // This used to pin a title, a description and an image here, and
  // because nested metadata REPLACES a parent field rather than merging
  // into it, every page on the site shared as "WHOA" with the ambassador
  // blurb and one orange card -- a link to a hoodie previewed
  // identically to a link to the returns policy.
  //
  // Left out, Next fills og:title and og:description from each page's own
  // title and description, and the nearest opengraph-image file supplies
  // the picture. So a page gets the right card by saying nothing, which
  // is the only arrangement that stays right as pages are added.
  openGraph: {
    type: "website",
    siteName: "WHOA",
  },
  // Same reasoning. With no title, description or images of its own,
  // Next mirrors whatever openGraph resolved to, so the two can never
  // disagree -- which is how product links kept previewing the generic
  // card on X while Facebook showed the product.
  twitter: {
    card: "summary_large_image",
  },
  // Site verification. Through metadata rather than a hand-written tag in
  // the head, so it lands on every page and survives any change to the
  // layout's markup. Pinterest only reads it on the homepage, but a claim
  // tag that exists in exactly one place is a claim that breaks the day
  // someone edits that place.
  verification: {
    other: {
      "p:domain_verify": "204421e31845d4a4bb02d3fc4ddaa2a0",
      // Meta, for Commerce Manager. A catalogue is not allowed to link
      // out to a domain nobody has proved they own, so Instagram
      // Shopping is gated behind this rather than merely improved by it.
      //
      // wearewhoa.art and not the .com: Meta treats them as separate
      // domains, and .art is where the product pages the feed links to
      // actually live.
      "facebook-domain-verification": "k7ewp3uedq76z2rhjaqq3pb2gmiez8",
    },
  },
};

export const viewport: Viewport = {
  // The field. This is what a phone paints its status bar and its
  // address bar with, so it has to be the page's own background or
  // the browser frames the site in the colour of the site it
  // replaced. Hardcoded rather than var(--field) because this is a
  // meta tag, read before any stylesheet.
  themeColor: "#a4dc78",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // No `dark` class on <html> any more. Nothing in the app uses a
  // dark: variant, so it was only ever announcing to the browser and
  // to any third-party widget that this is a dark site, which stopped
  // being true when the overworld palette landed.
  return (
    <html
      lang="en"
      className={`${bebas.variable} ${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* Who WHOA is, once, site-wide. Google and the AI crawlers both
            use this to tie every product, review and mention back to one
            brand rather than treating each page as an unrelated site.
            Only facts the site states elsewhere are in here: the phone
            number is the one on /contact, the email the one in the
            footer of every email we send. */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: ORGANIZATION_JSON_LD }}
        />
        {/* Outside SiteChrome so the immersive routes that opt out of the
            navbar — /, /pos, /oasis, /water, /go — are still counted. */}
        <PageViewTracker />
        <CartProvider>
          <SiteChrome>{children}</SiteChrome>
        </CartProvider>
      </body>
      {GA_MEASUREMENT_ID && <GoogleAnalytics gaId={GA_MEASUREMENT_ID} />}
      {CLARITY_PROJECT_ID && <Clarity projectId={CLARITY_PROJECT_ID} />}
    </html>
  );
}
