// Banner shown above the header. Safe to import on the server and in the browser.

export interface BannerConfig {
  /** Image URL (uploaded images live in notes/images and are included in backups) */
  image: string;
  title: string;
  subtitle: string;
  /** Optional link the banner opens */
  link: string;
  /** Height in pixels on wide screens (scales down on narrow ones) */
  height: number;
  /** cover: fill the strip (may crop); contain: show the whole image */
  fit: 'cover' | 'contain';
  align: 'left' | 'center' | 'right';
  /** Show the "Add a banner" strip while no banner is set */
  placeholder: boolean;
}

export const DEFAULT_BANNER: BannerConfig = {
  image: '',
  title: '',
  subtitle: '',
  link: '',
  height: 140,
  fit: 'cover',
  align: 'left',
  placeholder: true,
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Only same-site paths and http(s) URLs are accepted for the image and link */
function safeUrl(v: unknown): string {
  const s = str(v, 2000);
  return /^(https?:\/\/|\/(?!\/))/i.test(s) ? s : '';
}

export function normaliseBanner(input: Partial<BannerConfig> | null | undefined): BannerConfig {
  const b = input ?? {};
  const height = Number(b.height);
  return {
    image: safeUrl(b.image),
    title: str(b.title, 120),
    subtitle: str(b.subtitle, 240),
    link: safeUrl(b.link),
    height: Number.isFinite(height) ? Math.min(400, Math.max(48, Math.round(height))) : DEFAULT_BANNER.height,
    fit: b.fit === 'contain' ? 'contain' : 'cover',
    align: b.align === 'center' || b.align === 'right' ? b.align : 'left',
    placeholder: b.placeholder !== false,
  };
}

export const hasBanner = (b: BannerConfig) => !!(b.image || b.title || b.subtitle);
