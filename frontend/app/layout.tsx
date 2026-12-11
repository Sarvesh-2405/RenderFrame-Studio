import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RenderFrame Studio — HTML-to-Video & Voiceover Production Studio',
  description: 'Professional browser-to-video production studio for HTML/JS animations with deterministic frame rendering, multi-track timeline, and synchronized voiceover.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-studio-bg text-studio-text antialiased h-screen w-screen overflow-hidden flex flex-col">
        {children}
      </body>
    </html>
  );
}

