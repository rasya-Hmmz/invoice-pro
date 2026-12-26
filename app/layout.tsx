import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./invoice.css";


const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

function publicMetadataBase() {
  try {
    const url = new URL(process.env.INVOICE_BETA_ORIGIN ?? '');
    return url.protocol === 'https:' && url.href === `${url.origin}/` ? url : undefined;
  } catch { return undefined; }
}

export const metadata: Metadata = {
  metadataBase: publicMetadataBase(),
  title: { default: "Invoice Pro — Invoice untuk perorangan dan bisnis", template: "%s | Invoice Pro" },
  description: "Buat invoice, simpan PDF, dan pantau pembayaran bisnis Anda.",
  openGraph: {
    title: "Invoice Pro — Invoice untuk perorangan dan bisnis",
    description: "Buat invoice, simpan PDF, dan pantau pembayaran bisnis Anda.",
    type: "website",
    locale: "id_ID",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head><script dangerouslySetInnerHTML={{ __html: "try { var p=localStorage.getItem('theme'); document.documentElement.classList.toggle('dark',p==='dark'||(p!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)); } catch {}" }} /></head>
      <body className="invoice-app min-h-full">
        {children}
      </body>
    </html>
  );
}
