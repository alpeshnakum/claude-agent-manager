import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Workforce — Claude Agent Manager",
  description:
    "Live monitoring + exocortex for the Claude Code agent team. Watch the Planner route work, audit history, track cost.",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Workforce" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0d10",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
