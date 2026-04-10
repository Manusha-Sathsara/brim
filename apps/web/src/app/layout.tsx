import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Providers } from "@/components/Providers";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Brim — Hard spending limits for production AI",
  description: "Enforce per-key dollar caps, stop runaway agent loops, and cut duplicate LLM costs at the API edge.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#0B0F14] text-[#F1F5F9] antialiased selection:bg-[#10B981]/20 selection:text-[#10B981]">
        {children}
      </body>
    </html>
  );
}
