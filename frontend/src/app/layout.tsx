import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nal Identity — Enterprise IAM",
  description: "Enterprise Single Sign-On, RBAC, and Policy Governance Portal",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('nal-theme');if(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches){t='dark';}if(t==='dark'){document.documentElement.dataset.theme='dark';}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
