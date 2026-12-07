import path from 'path';
import { APP_DATA_DIR, readJson, writeJson } from './app-data';
import type { BannerConfig } from './banner-config';
import { DEFAULT_BANNER, normaliseBanner } from './banner-config';

const FILE = path.join(APP_DATA_DIR, 'banner.json');

export function readBanner(): BannerConfig {
  return normaliseBanner(readJson<Partial<BannerConfig>>(FILE, DEFAULT_BANNER));
}

export function saveBanner(input: Partial<BannerConfig>): BannerConfig {
  const banner = normaliseBanner(input);
  writeJson(FILE, banner);
  return banner;
}
