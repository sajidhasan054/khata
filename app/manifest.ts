import type { MetadataRoute } from 'next';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Khata', short_name: 'Khata', description: 'Our family income and spending', start_url: '/', display: 'standalone', background_color: '#9e1b32', theme_color: '#9e1b32',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Add an entry', url: '/#add' }],
  };
}
