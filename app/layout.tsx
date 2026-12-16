import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterServiceWorker from "./register-sw";
import SelectOnTap from "@/components/select-on-tap";

export const metadata: Metadata = {
  title: "StrongM8",
  description: "Your plan, logs and check-ins with your coach, all in one place.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "StrongM8",
  },
};

export const viewport: Viewport = {
  themeColor: "#2B4C7E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        {children}
        <RegisterServiceWorker />
        <SelectOnTap />
      </body>
    </html>
  );
}
