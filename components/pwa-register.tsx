'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker (public/sw.js) so the app can be installed and recently
 * viewed notes stay readable offline. Skipped in development, where caching would get in
 * the way of hot reload.
 */
export default function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      // Clean up a worker left over from a production run on the same address
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      return;
    }
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }, []);
  return null;
}
