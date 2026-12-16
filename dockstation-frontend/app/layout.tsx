import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { AuthGate } from "@/components/auth/AuthGate";
import { AppShell } from "@/components/shell/AppShell";
import { MotionProvider } from "@/components/MotionProvider";
import { AuthProvider } from "@/components/auth/AuthProvider";
import "./globals.css";

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});
const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Dockstation",
  description:
    "Field-notebook workspace for Study Plans, Placement Prep, Social Life, and Hagen.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${serif.variable} ${sans.variable} ${mono.variable}`}
    >
      <body className="min-h-full flex flex-col bg-surface text-on-surface font-sans">
        <MotionProvider>
          <AuthProvider>
            <AuthGate>
              <AppShell>{children}</AppShell>
            </AuthGate>
          </AuthProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
