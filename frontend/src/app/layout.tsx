import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/contexts/AuthContext";
import { LoadingProvider } from "@/contexts/LoadingContext";
import { GlobalLoadingBar } from "@/components/GlobalLoadingBar";
import { ServiceWorkerRegistrar } from "@/components/pwa/ServiceWorkerRegistrar";
import "@fontsource/source-serif-4/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/jetbrains-mono/700.css";
import "./fonts.css";
import { getChurchIdentity, churchIconSrc, FALLBACK_CHURCH_SHORT_NAME, FALLBACK_CHURCH_TITLE } from "@/lib/churchIdentity";
import { themeCss } from "@/lib/theme";
import "./globals.css";
import { FeedbackHost } from "@/components/feedback/FeedbackHost";

// The church colors come from the API at request time, so no page may be baked at build time.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const church = await getChurchIdentity();
  const title = church.name || FALLBACK_CHURCH_TITLE;
  const shortName = church.shortName || FALLBACK_CHURCH_SHORT_NAME;
  return {
    title,
    description: church.name
      ? `Portalul online: ${church.name}.`
      : "Portalul online al bisericii.",
    applicationName: shortName,
    appleWebApp: { capable: true, title: shortName, statusBarStyle: "default" },
    formatDetection: { telephone: false },
    icons: church.logoVersion
      ? { icon: churchIconSrc("64", church), apple: churchIconSrc("180", church) }
      : { icon: "/icons/favicon.png", apple: "/icons/apple-touch-icon.png" },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const church = await getChurchIdentity();
  return { themeColor: church.primaryColor, width: "device-width", initialScale: 1 };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const church = await getChurchIdentity();
  return (
    <html lang="ro" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try {
          const mode = localStorage.getItem('appearance');
          if (mode === 'light' || mode === 'dark') document.documentElement.dataset.appearance = mode;
        } catch {}` }} />
        {/* themeCss only ever returns validated #rrggbb values */}
        <style dangerouslySetInnerHTML={{ __html: themeCss(church) }} />
      </head>
      <body className="antialiased">
        <ServiceWorkerRegistrar />
        <LoadingProvider>
          <GlobalLoadingBar />
          <FeedbackHost />
          <AuthProvider>{children}</AuthProvider>
        </LoadingProvider>
      </body>
    </html>
  );
}
