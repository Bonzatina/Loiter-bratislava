export const homeUrl    = (lang: 'ru' | 'en'): string => lang === 'en' ? '/en' : '/'
export const aboutUrl   = (lang: 'ru' | 'en'): string => lang === 'en' ? '/en/about' : '/about'
export const wikiPrefix = (lang: 'ru' | 'en'): string => lang === 'en' ? '/en' : ''
export const wikiUrl    = (slug: string, lang: 'ru' | 'en'): string =>
  `${wikiPrefix(lang)}/${encodeURIComponent(slug)}`
export const mapHighlightUrl = (slug: string, lang: 'ru' | 'en'): string =>
  `${homeUrl(lang)}?highlight=${encodeURIComponent(slug)}`

// «Маршрут» hands the reader over to Google Maps. The link names the DESTINATION
// only — an object's `coords` from the wiki, public data. With no origin given
// Google starts from wherever the reader is and asks for that itself, so the
// reader's position never passes through this site. The destination is the pin,
// not the name: a search by name misses the obscure, the coordinates lead to
// exactly where our marker stands.

/**
 * Everything of a directions link but the destination, which is appended as
 * `lat,lng`. scripts/map.js receives this string in `DATA.directions`, so the
 * address of Google Maps is written once.
 */
export const directionsPrefix = (mode: 'walking' | null): string =>
  `https://www.google.com/maps/dir/?api=1${mode ? `&travelmode=${mode}` : ''}&destination=`

/** Directions from wherever the reader is to a point on the map. */
export const directionsUrl = (coords: readonly [number, number], mode: 'walking' | null): string =>
  directionsPrefix(mode) + encodeURIComponent(`${coords[0]},${coords[1]}`)
