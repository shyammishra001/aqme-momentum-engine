import type { Metadata } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Mono, Instrument_Serif, Space_Grotesk } from "next/font/google";
import "./globals.css";

const sg = Space_Grotesk({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sg",
  display: "swap",
});

const is = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-is",
  display: "swap",
});

const ibm = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AlphaPulse India — 5-Year Backtested Quant & Self-Learning Signal Engine",
  description:
    "Institutional-grade NSE/BSE research terminal: 5-year rule backtesting, multi-confirmation live signals, GitHub CSV signal log and adaptive self-learning weights for NIFTY 50, BANKNIFTY and FINNIFTY.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sg.variable} ${is.variable} ${ibm.variable}`}>
      <body className="min-h-screen bg-ink text-bone antialiased">{children}</body>
    </html>
  );
}
