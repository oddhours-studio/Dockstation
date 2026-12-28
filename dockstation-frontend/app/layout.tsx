import type { Metadata } from "next";
import { AuthGate } from "@/components/auth/AuthGate";
import { AppShell } from "@/components/shell/AppShell";
import { MotionProvider } from "@/components/MotionProvider";
import { AuthProvider } from "@/components/auth/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dockstation",
  description:
    "Field-notebook workspace for Study Plans, Placement Prep, Social Life, and Hagen.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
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
