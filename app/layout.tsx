import type { Metadata, Viewport } from "next";
import { Inter, Geist, Geist_Mono } from "next/font/google";
import { ConsentAnalytics } from "@/components/consent/ConsentAnalytics";
import { getLocale } from "next-intl/server";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { ProgressProvider } from "@/components/providers/ProgressProvider";
import { ServiceWorkerRegister } from "@/components/common/ServiceWorkerRegister";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// Display face for headings on the public site (landing, blog, legal)
const display = Geist({
  variable: "--font-display-face",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "StudioDesk - Studio Management",
  applicationName: "StudioDesk",
  description: "All-in-one platform for dance, Pilates, yoga, martial arts and music studios",
  keywords: "studio management, dance studio, Pilates studio, scheduling, students, instructors",
  // iOS: "Ana Ekrana Ekle" opens full screen like an app (icon: app/apple-icon.png)
  appleWebApp: { capable: true, title: "StudioDesk", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang={await getLocale()} suppressHydrationWarning>
      <body
        className={`${inter.variable} ${geistMono.variable} ${display.variable} antialiased`}
        suppressHydrationWarning
      >
        <ThemeProvider>
          <ProgressProvider>
            <QueryProvider>
              <TooltipProvider>{children}</TooltipProvider>
            </QueryProvider>
          </ProgressProvider>
          <Toaster richColors position="top-right" />
        </ThemeProvider>
        <ConsentAnalytics />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
