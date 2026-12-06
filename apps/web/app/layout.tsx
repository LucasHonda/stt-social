import type { Metadata, Viewport } from "next";
import "./studio.css";
export const metadata: Metadata = {
  title: "STT Social — Estúdio editorial",
  description: "Seu acervo, suas histórias, no seu tempo.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "STT Social",
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#181917",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
