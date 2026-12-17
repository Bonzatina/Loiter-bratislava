import type { WikiPage } from './wiki'
import { renderHeader, renderHtmlDocument, type LangConfig } from './shared'
import { homeUrl, mapHighlightUrl, wikiUrl, directionsUrl } from './routes'
import { UI_STRINGS, MARKER_COLOR, DOMAIN_COLOR, SPOT_TYPES, TRAVEL_MODE } from './constants'
import { nearest, formatDistance } from './nearby'
import { notesEnabled, stamp, notesContact, NOTE_MAX, type NoteErrorCode, type NoteValues } from './notes'

/** State of the visitor-note form after a submission attempt. */
export interface NoteState {
  status: 'ok' | 'err'
  code?: NoteErrorCode
  values?: NoteValues
}

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
   .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** Both language blocks share these keys; widen the literal types to string. */
type NoteStrings = { [K in keyof (typeof UI_STRINGS)['ru']['notes']]: string }

function errorText(n: NoteStrings, code?: NoteErrorCode): string {
  switch (code) {
    case 'short': return n.errShort
    case 'long':  return n.errLong
    case 'links': return n.errLinks
    case 'bot':   return n.errBot
    case 'rate':  return n.errRate
    case 'mail':  return n.errMail
    default:      return n.errBad
  }
}

function renderNoteForm(
  page: WikiPage,
  displayTitle: string,
  nav: 'ru' | 'en',
  noteState?: NoteState,
): string {
  // Notes are for objects a visitor can actually stand in front of: `place`
  // pages only — not districts, quarters, concepts or people.
  if (page.type !== 'place' || !notesEnabled()) return ''

  const ui = UI_STRINGS[nav].notes
  const { ts, sig } = stamp()
  const v = noteState?.values
  const isErr = noteState?.status === 'err'

  let banner = ''
  if (noteState?.status === 'ok') {
    banner = `<p class="note-banner note-ok">${ui.ok}</p>`
  } else if (isErr) {
    const contact = notesContact()
    const fallback = noteState?.code === 'mail' && contact
      ? ` <a href="mailto:${esc(contact)}?subject=${encodeURIComponent(`${displayTitle} — ${ui.button}`)}">${esc(contact)}</a>`
      : ''
    banner = `<p class="note-banner note-err">${errorText(ui, noteState?.code)}${fallback}</p>`
  }

  return `
    ${banner}
    <details class="note-box"${isErr ? ' open' : ''}>
      <summary>${ui.button}</summary>
      <form class="note-form" method="post" action="/note">
        <input type="hidden" name="slug" value="${esc(page.slug)}">
        <input type="hidden" name="lang" value="${nav}">
        <input type="hidden" name="ts" value="${ts}">
        <input type="hidden" name="sig" value="${sig}">
        <div class="nf-hp" aria-hidden="true">
          <label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
        </div>
        <p class="nf-intro">${ui.intro}</p>
        <label class="nf-label" for="nf-note">${ui.noteLabel}</label>
        <textarea id="nf-note" name="note" rows="6" maxlength="${NOTE_MAX}" required
                  placeholder="${esc(ui.notePh)}">${v ? esc(v.note) : ''}</textarea>
        <div class="nf-row">
          <label class="nf-field">${ui.visited} <span class="nf-opt">${ui.optional}</span>
            <input type="date" name="visited" value="${v ? esc(v.visited) : ''}">
          </label>
          <label class="nf-field">${ui.name} <span class="nf-opt">${ui.optional}</span>
            <input type="text" name="name" maxlength="80" value="${v ? esc(v.name) : ''}">
          </label>
          <label class="nf-field">${ui.email} <span class="nf-opt">${ui.optional}</span>
            <input type="email" name="email" maxlength="120" value="${v ? esc(v.email) : ''}">
          </label>
        </div>
        <button class="nf-submit" type="submit">${ui.submit}</button>
        <p class="nf-privacy">${ui.privacy}</p>
      </form>
    </details>`
}

// ── Where the page sits ──────────────────────────────────────────────────────
// The district and quarter badges name where a page belongs. When there is a page
// for that district or quarter, the badge links to it and carries its title; when
// there is none, the badge stays the bare value.

const key = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const pageTitle = (p: WikiPage, lang: 'ru' | 'en'): string => (lang === 'en' && p.enTitle) || p.title

function areaPageOf(page: WikiPage, pages: WikiPage[]): WikiPage | undefined {
  if (!page.district || page.type === 'district') return undefined
  const k = key(page.district)
  return pages.find(p => p.type === 'district' && key(p.district ?? p.slug) === k)
}

function subareaPageOf(page: WikiPage, pages: WikiPage[]): WikiPage | undefined {
  if (!page.quarter) return undefined
  const k = key(page.quarter)
  return pages.find(p => p.type === 'quarter' && p.slug !== page.slug && key(p.slug) === k)
}

function placeBadge(value: string, target: WikiPage | undefined, lang: 'ru' | 'en'): string {
  if (!target) return `<span class="badge">${esc(value)}</span>`
  return `<a class="badge badge-link" href="${wikiUrl(target.slug, lang)}">${esc(pageTitle(target, lang))}</a>`
}

// ── Маршрут ──────────────────────────────────────────────────────────────────
// A link out to Google Maps, from wherever the reader is to this object — see
// routes.ts. A plain link: no script, no request of ours, and `noreferrer` so
// Google is not told which page the reader left. `compact` is the form for a
// «Рядом» row, where the word gives way to the arrow on a narrow screen.

function directionsLink(coords: [number, number], lang: 'ru' | 'en', compact = false): string {
  const ui = UI_STRINGS[lang]
  return `<a class="${compact ? 'nearby-route' : 'directions'}" href="${esc(directionsUrl(coords, TRAVEL_MODE))}"` +
    ` target="_blank" rel="noopener noreferrer" title="${ui.directionsTitle}"` +
    `${compact ? ` aria-label="${ui.directions}"` : ''}><span>${ui.directions}</span> ↗</a>`
}

// ── Рядом ────────────────────────────────────────────────────────────────────
// The nearest objects, each with the dot it has on the map and its distance.
// Rendered on the server from the page list already in memory, so it costs no
// request and works without JavaScript. See nearby.ts for the rules.

/** Page types «Рядом» chooses from. The pages it is shown on are SPOT_TYPES. */
const NEARBY_TYPES: readonly string[] = ['place']

/** The colour scripts/map.js gives the page's marker. */
function markerColor(p: WikiPage): string {
  if (p.type === 'place' && p.domain) {
    for (const d of p.domain.split(',').map(s => s.trim())) {
      if (DOMAIN_COLOR[d]) return DOMAIN_COLOR[d]
    }
  }
  return MARKER_COLOR[p.type] ?? '#666'
}

function renderNearby(page: WikiPage, pages: WikiPage[], lang: 'ru' | 'en'): string {
  if (!SPOT_TYPES.includes(page.type)) return ''
  const around = nearest(page, pages, NEARBY_TYPES)
  if (!around.length) return ''
  const ui = UI_STRINGS[lang]
  const items = around.map(({ page: p, km }) =>
    `<li><span class="nearby-dot" style="background:${markerColor(p)}"></span>` +
    `<a href="${wikiUrl(p.slug, lang)}">${esc(pageTitle(p, lang))}</a>` +
    `<span class="nearby-dist">${formatDistance(km, lang)}</span>` +
    `${directionsLink(p.coords!, lang, true)}</li>`,
  ).join('\n        ')
  return `<section class="nearby">
      <h2>${ui.nearby}</h2>
      <ul>
        ${items}
      </ul>
      <p class="nearby-hint">${ui.nearbyHint}</p>
    </section>`
}

export function renderDetailPage(
  page: WikiPage,
  bodyHtml: string,
  langConfig: LangConfig,
  displayTitle: string,
  noteState?: NoteState,
  /** Every page — what the badges link to and «Рядом» chooses from. */
  pages: WikiPage[] = [],
): string {
  const navLang = langConfig.nav ?? langConfig.current
  const meta = [
    `<span class="badge">${page.type}</span>`,
    page.district ? placeBadge(page.district, areaPageOf(page, pages), navLang) : '',
    page.quarter ? placeBadge(page.quarter, subareaPageOf(page, pages), navLang) : '',
    page.domain    ? `<span class="badge">${page.domain}</span>`    : '',
    page.coords    ? `<span class="badge">${page.coords[0]}, ${page.coords[1]}</span>` : '',
  ].filter(Boolean).join('')

  const nav    = langConfig.nav ?? langConfig.current
  const ui     = UI_STRINGS[nav]
  const backHref = homeUrl(nav)
  const mapHref  = page.coords ? mapHighlightUrl(page.slug, nav) : undefined
  const routeLink = page.coords && SPOT_TYPES.includes(page.type) ? directionsLink(page.coords, nav) : ''

  return renderHtmlDocument({
    lang:   langConfig.current,
    title:  `${displayTitle} — Loiter: Bratislava`,
    styles: ['/styles/shared.css', '/styles/detail.css'],
    body: `${renderHeader(undefined, langConfig)}
  <div class="page-body">
    <div class="page-nav">
      <a class="back" href="${backHref}">${ui.backToMap}</a>
      ${mapHref ? `<a class="show-on-map" href="${mapHref}">${ui.showOnMap}</a>` : ''}
      ${routeLink}
    </div>
    <h1>${displayTitle}</h1>
    <div class="meta">${meta}</div>
    <div class="body">${bodyHtml}</div>
    ${renderNearby(page, pages, nav)}
    ${renderNoteForm(page, displayTitle, nav, noteState)}
  </div>`,
  })
}
