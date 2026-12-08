import type { Metadata } from "next";
import { DashboardProvider } from "@/components/dashboard/dashboard-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Northstar — Business intelligence",
  description:
    "A local-first business intelligence dashboard with synthetic demo data and an integrated document assistant.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <DashboardProvider>{children}</DashboardProvider>
      </body>
    </html>
  );
}
