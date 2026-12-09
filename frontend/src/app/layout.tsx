import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nal Identity — Enterprise IAM",
  description: "Enterprise Single Sign-On, RBAC, and Policy Governance Portal",
};

const THEME_INIT_SCRIPT = `(function(){try{var d=document.documentElement;var t=localStorage.getItem('nal-theme');var s=localStorage.getItem('nal-style');var sb=localStorage.getItem('nal-sidebar-collapsed');d.dataset.theme=(t==='dark')?'dark':'light';d.dataset.style=(s==='workos'||s==='pzn')?s:'notion';if(sb==='true'){d.dataset.sidebar='collapsed';}var raw=localStorage.getItem('nal-palette');if(raw){var c=JSON.parse(raw);var p=function(h){var m=/^#?([0-9a-f]{6})$/i.exec((h||'').trim());return m?[parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16)]:null};var dk=function(rgb){return(0.299*rgb[0]+0.587*rgb[1]+0.114*rgb[2])/255<0.52};var sh=function(rgb,n){return'#'+rgb.map(function(v){return Math.max(0,Math.min(255,v+n)).toString(16).padStart(2,'0')}).join('')};var cRgb=p(c.canvas),pRgb=p(c.primary),aRgb=p(c.accent);if(cRgb&&pRgb&&aRgb){var dc=dk(cRgb),isPzn=d.dataset.style==='pzn',isW=d.dataset.style==='workos';var st=d.style;st.setProperty('--bg-canvas',c.canvas);st.setProperty('--bg-topbar','rgba('+cRgb.join(',')+','+(dc?0.9:0.92)+')');if(dc){var sf=sh(cRgb,12);st.setProperty('--bg-surface',sf);st.setProperty('--bg-sidebar',sf);st.setProperty('--bg-surface-muted',sh(cRgb,22));st.setProperty('--bg-surface-hover',sh(cRgb,32));st.setProperty('--text-primary','#f5f5f4');st.setProperty('--text-secondary','#c7c6c2');st.setProperty('--text-muted','#8d8c88');st.setProperty('--border-ink',isPzn?'#f1ede2':sh(cRgb,44));st.setProperty('--border-strong',isPzn?'#f1ede2':sh(cRgb,44));st.setProperty('--border-subtle',isPzn?'rgba(241,237,226,0.24)':sh(cRgb,30));}else{st.setProperty('--bg-surface','#ffffff');st.setProperty('--bg-sidebar',sh(cRgb,-6));st.setProperty('--bg-surface-muted',sh(cRgb,-7));st.setProperty('--bg-surface-hover',sh(cRgb,-14));st.setProperty('--text-primary',isW?'#29363d':'#191918');st.setProperty('--text-secondary',isW?'#656b8a':'#5a5955');st.setProperty('--text-muted',isW?'#8f96bd':'#8b8984');st.setProperty('--border-ink',isPzn?'#0e0e0e':'#e5e4e0');st.setProperty('--border-strong',isPzn?'#0e0e0e':'#dad8d2');st.setProperty('--border-subtle',isPzn?'rgba(14,14,14,0.24)':'#e7e6e3');}st.setProperty('--brand-primary',c.primary);st.setProperty('--brand-primary-hover',sh(pRgb,dk(pRgb)?20:-20));st.setProperty('--brand-primary-ink',dk(pRgb)?'#ffffff':'#191918');st.setProperty('--brand-ring','rgba('+pRgb.join(',')+',0.25)');st.setProperty('--brand-acid',c.accent);st.setProperty('--brand-acid-ink',dk(aRgb)?'#ffffff':'#191918');st.setProperty('--brand-soft',c.accent);st.setProperty('--brand-soft-text',dk(aRgb)?'#ffffff':'#191918');st.setProperty('--brand-soft-border',isPzn?(dc?'#f1ede2':'#0e0e0e'):'rgba('+pRgb.join(',')+',0.28)');}}}catch(e){}})();`;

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
