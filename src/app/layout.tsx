import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";
import { InteractiveDotGrid } from "@/components/InteractiveDotGrid";
import { Navbar } from "@/components/Navbar";
import { AuthModal } from "@/components/AuthModal";
import { TopupModal } from "@/components/TopupModal";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OnePlace — Every Free & Paid AI Model in One Place",
  description:
    "OnePlace is a unified AI playground and OpenAI/Anthropic-compatible gateway. 1M free tokens monthly plus instant micro top-ups from ₹85 / $0.99.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="relative min-h-full flex flex-col">
        <AppProvider>
          <InteractiveDotGrid />
          <Navbar />
          <main className="relative z-10 flex-1 flex flex-col">{children}</main>
          <AuthModal />
          <TopupModal />
        </AppProvider>
      </body>
    </html>
  );
}
