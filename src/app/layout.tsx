import "./globals.css";
import "./overview-dashboard.css";
import "./player-profile.css";
import "./battles.css";
import "./card-sorting.css";
import "./card-form-badges.css";
import "./api-explorer.css";
import "./deck-generator.css";
import "./advanced/legacy.css";
import "./advanced/workspace.css";
import "../components/collection-card-details.css";
import "../components/elixir-icon.css";
import "./revamp.css";
import "./profile-quick-actions.css";
import "./theme.css";
import "./arena/shell.css";
import "./arena/surfaces.css";
import "./arena/cards.css";
import "./arena/sections.css";
import "./arena/battle.css";
import "./arena/squad.css";
import "./arena/loader.css";
import "./arena/finder.css";
import "./arena/forge.css";
import "./arena/upgrade.css";
import "./arena/home.css";
import "./arena/boards.css";
import "./arena/kit.css";
import "./arena/fit.css";
import "./arena/adapt.css";
import "./arena/phone.css";
import "./arena/motion.css";
import { ThemeProvider } from "../components/ThemeProvider";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  metadataBase: new URL("https://royaleon.vercel.app"),
  alternates: { canonical: "/" },
  applicationName: "Royaleon",
  title: {
    default: "Royaleon — Clash Royale Companion",
    template: "%s | Royaleon",
  },
  description: "Royaleon is an unofficial Clash Royale companion for your cards, decks, battles, strategies, and public game data.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/brand/royaleon-mark.svg", type: "image/svg+xml" },
      { url: "/brand/royaleon-192.png", type: "image/png", sizes: "192x192" },
    ],
    shortcut: "/brand/royaleon-mark.svg",
    apple: [{ url: "/brand/royaleon-192.png", sizes: "192x192", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Royaleon",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    type: "website",
    title: "Royaleon — Clash Royale Companion",
    description: "Your cards. Your deck. Your arena. One simple companion.",
    siteName: "Royaleon",
    url: "/",
    images: [{ url: "/brand/royaleon-192.png", width: 192, height: 192, alt: "Royaleon logo" }],
  },
  twitter: {
    card: "summary",
    title: "Royaleon — Clash Royale Companion",
    images: ["/brand/royaleon-192.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#050f2e",
};
const themeBootstrap = `(function(){try{var saved=localStorage.getItem("royaleon-theme");var theme=saved==="light"?"light":"dark";document.documentElement.dataset.theme=theme;document.documentElement.style.colorScheme=theme;document.documentElement.dataset.royaleonCursor=localStorage.getItem("royaleon-custom-cursor")==="off"?"off":"on";}catch(_){document.documentElement.dataset.theme="dark";document.documentElement.dataset.royaleonCursor="on";}})();`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{__html:themeBootstrap}}/><noscript><style>{".ri-gates{display:none!important}"}</style></noscript></head>
      <body><ThemeProvider>{children}</ThemeProvider></body>
    </html>
  );
}
