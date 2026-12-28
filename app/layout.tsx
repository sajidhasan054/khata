import '@fontsource-variable/anek-bangla';
import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Khata', description: 'Our family income and spending', robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Khata', statusBarStyle: 'default' }, icons: { icon: '/icon-192.png', apple: '/apple-icon.png' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#9e1b32' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
