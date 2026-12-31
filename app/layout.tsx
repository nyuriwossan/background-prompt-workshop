import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

const title = "背景プロンプト工房｜背景を場面として設計する";
const description = "日本語で場所・光・空気・奥行きを選び、AI画像生成向けの自然な英語背景プロンプトを作るWebアプリです。";

export async function generateMetadata(): Promise<Metadata> {
  const incoming = await headers();
  const host = incoming.get("x-forwarded-host") || incoming.get("host") || "localhost";
  const protocol = incoming.get("x-forwarded-proto") || (host.includes("localhost") ? "http" : "https");
  const origin = `${protocol}://${host}`;
  return {
    title, description,
    icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
    openGraph: { title, description, type: "website", url: origin, images: [{ url: `${origin}/og.png`, width: 1734, height: 909, alt: "背景プロンプト工房" }] },
    twitter: { card: "summary_large_image", title, description, images: [`${origin}/og.png`] },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#090d0c" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}<footer><p data-tool-terms="1.0">個人・商用利用OK／出力物の配布・販売OK／クレジット不要<br />ツール本体の無断改変・再配布・販売・転用は禁止<br /><a href="/terms.html">詳しい利用条件</a></p></footer></body></html>;
}
