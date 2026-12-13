// src/app/layout.tsx
import type { Metadata } from "next";

import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000"),
  title: {
    default: "Invitely — Event Invitation Platform",
    template: "%s | Invitely",
  },
  description: "Create stunning digital invitations for weddings, birthdays, conferences, and more. Manage RSVPs, generate admission cards, and check in guests — all in one place.",
  openGraph: {
    title: "Invitely — Event Invitation Platform",
    description: "Digital invitations, RSVPs and QR check-in for weddings, birthdays, conferences and more.",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og-image.jpg"] },
  keywords: ["invitation", "RSVP", "event", "wedding", "digital invite", "QR code"],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning>
        <body className="antialiased">{children}</body>
      </html>
    </ClerkProvider>
  );
}
