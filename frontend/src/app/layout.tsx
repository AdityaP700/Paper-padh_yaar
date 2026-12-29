import type { Metadata } from "next";
import { VoiceHoverProvider } from "@/components/VoiceHoverProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Paper Padh, Yaar",
  description: "Papers that explain themselves. Drop a paper in. It reads it back, one idea at a time, and stops when you say samjha nahi.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-[#fdf9ef] text-[#09090b] antialiased selection:bg-[#ffe083] selection:text-[#09090b]">
        {children}
        <VoiceHoverProvider />
      </body>
    </html>
  );
}
