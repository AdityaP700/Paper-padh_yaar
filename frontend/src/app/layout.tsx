import type { Metadata } from "next";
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
          href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-white text-[#09090b] antialiased selection:bg-[#ffe083] selection:text-[#09090b]">
        {children}
      </body>
    </html>
  );
}
