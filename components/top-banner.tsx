'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DEFAULT_BANNER, hasBanner, normaliseBanner, type BannerConfig } from '@/lib/banner-config';
import { uploadImage } from '@/lib/upload-image';

async function save(b: BannerConfig): Promise<BannerConfig> {
  const r = await fetch('/api/banner', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  if (!r.ok) throw new Error('Could not save the banner');
  return r.json();
}

/**
 * Banner strip above the header: an image and/or a title and subtitle, optionally linked.
 * Edit it with the button on the banner, the "⋯" menu, or the command palette.
 */
export default function TopBanner({ initial }: { initial: BannerConfig }) {
  const router = useRouter();
  const [banner, setBanner] = useState(initial);
  const [draft, setDraft] = useState<BannerConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Opened from the "⋯" menu and the command palette
  useEffect(() => {
    const open = () => setDraft((d) => d ?? { ...banner, placeholder: true });
    window.addEventListener('kb-edit-banner', open);
    return () => window.removeEventListener('kb-edit-banner', open);
  }, [banner]);

  const shown = draft ?? banner;
  const set = (patch: Partial<BannerConfig>) => setDraft((d) => normaliseBanner({ ...(d ?? banner), ...patch }));

  const commit = async (next: BannerConfig) => {
    setBusy(true);
    setError('');
    try {
      setBanner(await save(next));
      setDraft(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      set({ image: await uploadImage(file) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // Nothing set and not editing: a slim strip to add one (can be dismissed)
  if (!hasBanner(shown) && !draft) {
    if (!banner.placeholder) return null;
    return (
      <div className="flex items-center justify-center gap-3 border-b border-dashed border-gray-300 bg-gray-50 px-4 py-1.5 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-900/60 dark:text-gray-400">
        <button type="button" onClick={() => setDraft({ ...banner })} className="rounded px-2 py-0.5 hover:bg-gray-200 hover:text-blue-600 dark:hover:bg-gray-800">
          ＋ Add a banner
        </button>
        <button
          type="button"
          onClick={() => void commit({ ...banner, placeholder: false })}
          className="rounded px-1.5 hover:bg-gray-200 dark:hover:bg-gray-800"
          title="Hide this strip (add a banner later from the ⋯ menu)"
          aria-label="Hide the banner strip"
        >
          ×
        </button>
      </div>
    );
  }

  const h = shown.height;
  const stripHeight = `clamp(48px, ${(h / 14.4).toFixed(2)}vw, ${h}px)`;
  const textBlock = (shown.title || shown.subtitle) && (
    <div className={`relative z-10 flex h-full flex-col justify-center px-6 md:px-10 ${shown.align === 'center' ? 'items-center text-center' : shown.align === 'right' ? 'items-end text-right' : 'items-start'}`}>
      {shown.title && <p className="text-xl font-bold text-white drop-shadow md:text-3xl">{shown.title}</p>}
      {shown.subtitle && <p className="mt-1 hidden max-w-3xl text-sm text-white/90 drop-shadow sm:block md:text-base">{shown.subtitle}</p>}
    </div>
  );
  const strip = (
    <div
      className={`relative w-full overflow-hidden ${shown.image ? 'bg-gray-900' : 'bg-gradient-to-r from-blue-700 via-indigo-600 to-sky-500'}`}
      style={{ height: stripHeight }}
    >
      {shown.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown.image} alt="" className={`absolute inset-0 h-full w-full ${shown.fit === 'contain' ? 'object-contain' : 'object-cover'}`} />
      )}
      {shown.image && (shown.title || shown.subtitle) && (
        <div className={`absolute inset-0 ${shown.align === 'center' ? 'bg-black/35' : shown.align === 'right' ? 'bg-gradient-to-l from-black/60 via-black/25 to-transparent' : 'bg-gradient-to-r from-black/60 via-black/25 to-transparent'}`} />
      )}
      {textBlock}
    </div>
  );

  return (
    <>
    {/* The banner stays pinned at the top while scrolling; sticky panels read --banner-h to sit below it */}
    <style>{`:root{--banner-h:calc(${stripHeight} + 1px)}`}</style>
    <div className="group sticky top-0 z-40 border-b border-gray-200 dark:border-gray-800">
      {shown.link && !draft ? (
        <a href={shown.link} target={/^https?:/i.test(shown.link) ? '_blank' : undefined} rel="noreferrer">
          {strip}
        </a>
      ) : (
        strip
      )}

      {!draft && (
        <button
          type="button"
          onClick={() => setDraft({ ...banner })}
          className="absolute right-3 top-2 z-20 rounded-md bg-black/50 px-2.5 py-1 text-xs text-white opacity-0 backdrop-blur transition group-hover:opacity-100 focus:opacity-100"
        >
          Edit banner
        </button>
      )}
    </div>

      {draft && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void commit(draft);
          }}
          className="border-t border-gray-200 bg-white p-4 text-sm dark:border-gray-800 dark:bg-gray-900"
        >
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="md:col-span-2">
              <span className="mb-1 block text-xs font-medium">Image</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="rounded-md border px-3 py-1.5 dark:border-gray-600">
                  {busy ? 'Uploading…' : draft.image ? 'Replace image…' : 'Upload image…'}
                </button>
                <input
                  value={draft.image}
                  onChange={(e) => set({ image: e.target.value })}
                  placeholder="or paste an image URL (https://…)"
                  className="min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 dark:border-gray-700 dark:bg-gray-950"
                  aria-label="Image URL"
                />
                {draft.image && (
                  <button type="button" onClick={() => set({ image: '' })} className="rounded-md border px-3 py-1.5 dark:border-gray-600">
                    Remove image
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void upload(f);
                }}
              />
            </div>
            <label className="text-xs font-medium">
              Title
              <input value={draft.title} onChange={(e) => set({ title: e.target.value })} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 font-normal dark:border-gray-700 dark:bg-gray-950" />
            </label>
            <label className="text-xs font-medium">
              Subtitle
              <input value={draft.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 font-normal dark:border-gray-700 dark:bg-gray-950" />
            </label>
            <label className="text-xs font-medium">
              Link (optional)
              <input value={draft.link} onChange={(e) => set({ link: e.target.value })} placeholder="https://… or /views" className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 font-normal dark:border-gray-700 dark:bg-gray-950" />
            </label>
            <label className="text-xs font-medium">
              Height: {draft.height}px
              <input type="range" min={48} max={400} step={4} value={draft.height} onChange={(e) => set({ height: Number(e.target.value) })} className="mt-2 w-full" />
            </label>
            <label className="text-xs font-medium">
              Image fit
              <select value={draft.fit} onChange={(e) => set({ fit: e.target.value as BannerConfig['fit'] })} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 font-normal dark:border-gray-700 dark:bg-gray-950">
                <option value="cover">Fill the strip (may crop)</option>
                <option value="contain">Show the whole image</option>
              </select>
            </label>
            <label className="text-xs font-medium">
              Text position
              <select value={draft.align} onChange={(e) => set({ align: e.target.value as BannerConfig['align'] })} className="mt-1 w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 font-normal dark:border-gray-700 dark:bg-gray-950">
                <option value="left">Left</option>
                <option value="center">Centre</option>
                <option value="right">Right</option>
              </select>
            </label>
          </div>
          {!hasBanner(draft) && <p className="mt-3 text-xs text-gray-500">Add an image or a title to see the banner here.</p>}
          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="rounded-md bg-blue-600 px-4 py-1.5 text-white hover:bg-blue-700 disabled:opacity-50">
              Save banner
            </button>
            <button type="button" onClick={() => setDraft(null)} className="rounded-md border px-4 py-1.5 dark:border-gray-600">
              Cancel
            </button>
            {hasBanner(banner) && (
              <button
                type="button"
                onClick={() => confirm('Remove the banner?') && void commit({ ...DEFAULT_BANNER })}
                className="ml-auto rounded-md border border-red-300 px-4 py-1.5 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950"
              >
                Remove banner
              </button>
            )}
          </div>
        </form>
      )}
    </>
  );
}
