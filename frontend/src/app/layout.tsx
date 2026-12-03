import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nal Identity — Enterprise IAM",
  description: "Enterprise Single Sign-On, RBAC, and Policy Governance Portal",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
