import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import { cookies, headers } from "next/headers";
import { LangProvider } from "./i18n/lang";
import { LANG_COOKIE, langOf } from "./i18n/translate";
import "./globals.css";

// Self-hosted by next/font: no request reaches Google from the browser
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Dungeon Master - Second Brain Dashboard",
  description: "Live query engine and companion app for D&D 5e campaign wiki",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const lang = langOf((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get("accept-language"));
  return (
    <html lang={lang} className={`${inter.variable} ${outfit.variable}`}>
      <body><LangProvider lang={lang}>{children}</LangProvider></body>
    </html>
  );
}
