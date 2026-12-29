import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Kyamz API — Build without limits", description: "A developer-first API platform. Explore endpoints, manage API keys, and monitor usage.", metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://kyamz.dev"), openGraph: { title: "Kyamz API", description: "One API platform. Endless possibilities.", type: "website" } };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="id"><body>{children}</body></html>; }
