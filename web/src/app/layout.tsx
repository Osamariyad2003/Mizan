import type { Metadata } from "next";
import "./globals.css";
import { NavTransitionProvider } from "@/components/NavTransitionContext";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  title: "ميزان | البحث القانوني الأردني والدولي",
  description:
    "منصة بحث وتحليل قانوني هجينة في التشريعات الأردنية والاتفاقيات والمعاهدات الدولية مع استشهادات موثقة بالمواد.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        <NavTransitionProvider>
          <SiteShell>{children}</SiteShell>
        </NavTransitionProvider>
      </body>
    </html>
  );
}
