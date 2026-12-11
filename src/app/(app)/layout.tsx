import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/noto-sans-devanagari";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "@/components/theme";

export const metadata: Metadata = {
  title: { default: "Bohre Brothers EV — Agency", template: "%s · Bohre EV" },
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Bohre EV", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f2ea" }, { media: "(prefers-color-scheme: dark)", color: "#0d1311" }] };

export default function AppRoot({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <body className="min-h-dvh">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
