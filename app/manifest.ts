import type { MetadataRoute } from 'next';
import { APP_NAME, APP_SHORT_NAME } from '@/lib/app-name';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_SHORT_NAME,
    description: 'Technical logbook: case notes, runbooks and knowledge',
    start_url: '/',
    display: 'standalone',
    background_color: '#111827',
    theme_color: '#2563eb',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
    shortcuts: [
      { name: 'New note', url: '/notes/new' },
      { name: 'Seen this before?', url: '/similar' },
      { name: 'Open cases', url: '/views?view=open-cases' },
    ],
  };
}
