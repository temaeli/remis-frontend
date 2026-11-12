import type { SvgIcon } from './icons.service';

/**
 * The inline SVG icon set (`tag-icons.constants.ts`), loaded as a chunk of its
 * own instead of being part of the main bundle.
 *
 * The set is well over a megabyte of markup. In its own chunk it downloads
 * alongside the startup requests rather than inside the main bundle, and its
 * file name only changes when an icon does, so browsers keep it cached across
 * releases.
 *
 * The app initializer in `material.config.ts` awaits {@link loadSvgIcons}, so by
 * the time any component renders, {@link svgIcons} returns the full set and
 * synchronous lookups behave as they did when the set was imported directly.
 */
let icons: SvgIcon[] = [];
let loading: Promise<SvgIcon[]> | undefined;

export function loadSvgIcons(): Promise<SvgIcon[]> {
  loading ??= import('./tag-icons.constants').then((m) => (icons = m.SVG_ICONS));
  // A failed download is retried on the next call rather than remembered.
  loading.catch(() => (loading = undefined));
  return loading;
}

/** The loaded set; empty only before the startup initializer has finished. */
export function svgIcons(): SvgIcon[] {
  return icons;
}
