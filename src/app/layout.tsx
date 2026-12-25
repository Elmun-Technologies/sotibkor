import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { getMessages } from "@/i18n";
import { SupabaseSessionSync } from "@/components/auth/SupabaseSessionSync";
import { AnalyticsTracker } from "@/components/analytics/AnalyticsTracker";

// FOUC yo'q: paint'dan oldin localStorage 'theme' -> <html data-theme>.
// Tanlov bo'lmasa data-theme qo'yilmaydi — CSS system afzalligini ishlatadi.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;

// Brendbuk shriftlari (Google Fonts, OFL; lotin to'plami — oʻ/gʻ uchun U+02BB bor):
// Inter — matn, Onest — sarlavha, IBM Plex Mono — raqam va yorliqlar.
const fontText = localFont({
  src: "./fonts/Inter-Variable.woff2",
  variable: "--font-text",
  weight: "400 700",
  display: "swap",
});
const fontDisplay = localFont({
  src: "./fonts/Onest-Variable.woff2",
  variable: "--font-display",
  weight: "400 700",
  display: "swap",
});
const fontData = localFont({
  src: [
    { path: "./fonts/IBMPlexMono-400.woff2", weight: "400" },
    { path: "./fonts/IBMPlexMono-500.woff2", weight: "500" },
    { path: "./fonts/IBMPlexMono-600.woff2", weight: "600" },
  ],
  variable: "--font-data",
  display: "swap",
});

const t = getMessages();

export const metadata: Metadata = {
  title: `${t.app.name} — ${t.app.tagline}`,
  description: t.app.comingSoonDesc,
  openGraph: {
    title: `${t.app.name} — ${t.app.tagline}`,
    description: t.app.comingSoonDesc,
    locale: "uz_UZ",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${t.app.name} — ${t.app.tagline}`,
    description: t.app.comingSoonDesc,
  },
  robots: { index: true, follow: true },
  // PWA/mobil-birinchi: telefonda "Bosh ekranga qo'shish" bilan ilovadek ishlaydi.
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: t.app.name,
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0b0e",
  colorScheme: "dark light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uz" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body
        className={`${fontText.variable} ${fontDisplay.variable} ${fontData.variable} antialiased`}
      >
        <SupabaseSessionSync />
        <AnalyticsTracker />
        {children}
      </body>
    </html>
  );
}
