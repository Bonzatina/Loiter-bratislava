import type { WikiPage } from './wiki'
import { MARKER_COLOR, DOMAIN_COLOR, LEGEND_TYPES, ROUTES, UI_STRINGS, SPOT_TYPES, TRAVEL_MODE } from './constants'
import { directionsPrefix } from './routes'
import { renderHeader, renderHtmlDocument } from './shared'
import { textSearchEnabled } from './search'

export function renderPage(pages: WikiPage[], lang: 'ru' | 'en' = 'ru'): string {
  return renderHtmlDocument({
    lang,
    title:  'Loiter: Bratislava',
    styles: [
      '/vendor/leaflet/leaflet.css',
      '/styles/shared.css',
      '/styles/map.css',
    ],
    body: `
${renderHeader(undefined, { current: lang })}

<div class="legend">
  ${Object.entries(LEGEND_TYPES).map(([type, color]) =>
    `<button class="legend-btn" data-type="${type}"><span class="dot" style="background:${color}"></span>${UI_STRINGS[lang].legend[type] ?? type}</button>`
  ).join('')}
</div>

<div id="map"></div>

<div class="search-wrap">
  <input type="search" id="search-input" placeholder="${textSearchEnabled() ? UI_STRINGS[lang].searchPlaceholder : UI_STRINGS[lang].searchPlaceholderNames}" autocomplete="off">
  <button id="search-clear" aria-label="Clear" style="display:none">✕</button>
</div>

<div class="content" id="list-content"></div>

<script src="/vendor/leaflet/leaflet.js"></script>
<script>
  window.DATA = {
    pages: ${JSON.stringify(pages)},
    textSearch: ${textSearchEnabled()},
    routes: ${JSON.stringify(ROUTES)},
    colors: ${JSON.stringify(MARKER_COLOR)},
    domainColors: ${JSON.stringify(DOMAIN_COLOR)},
    legendTypes: ${JSON.stringify(Object.keys(LEGEND_TYPES))},
    legendColors: ${JSON.stringify(LEGEND_TYPES)},
    lang: ${JSON.stringify(lang)},
    ui: ${JSON.stringify(UI_STRINGS[lang])},
    directions: ${JSON.stringify({ prefix: directionsPrefix(TRAVEL_MODE), types: SPOT_TYPES })}
  }
</script>
<script src="/scripts/map.js"></script>`,
  })
}
