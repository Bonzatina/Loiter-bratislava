import express from 'express'
import compression from 'compression'
import fs from 'fs/promises'
import path from 'path'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'
import matter from 'gray-matter'
import { marked } from 'marked'
import { loadWikiPages } from './wiki'
import { renderPage, renderDetailPage, renderAboutPage } from './templates'
import { wikiPrefix, wikiUrl } from './routes'
import { notesEnabled, validateNote, sendNote } from './notes'
import { esc, type NoteState } from './page-detail'
import { searchPages, warmSearch, textSearchEnabled } from './search'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ASSETS_ROOT  = path.resolve(__dirname, '../assets')
const STYLES_ROOT  = path.resolve(__dirname, '../styles')
const SCRIPTS_ROOT = path.resolve(__dirname, '../scripts')
// Leaflet comes out of the installed npm package, not from a CDN: every marker and
// list row is drawn by a script that waits for the library, so a slow unpkg.com was
// an empty page. The version is pinned exactly in package.json — Leaflet 2 drops the
// global `L` that scripts/map.js is written against.
const LEAFLET_ROOT = path.join(
  path.dirname(createRequire(import.meta.url).resolve('leaflet/package.json')),
  'dist',
)

const app = express()
const PORT = process.env.PORT ? Number(process.env.PORT) : 3002

// Render (and any other proxy host) forwards the visitor IP in X-Forwarded-For;
// without this the note rate limiter would see one address for everyone.
app.set('trust proxy', 1)

app.use(compression())
app.use('/assets',  express.static(ASSETS_ROOT))
app.use('/styles',  express.static(STYLES_ROOT))
app.use('/scripts', express.static(SCRIPTS_ROOT))
app.use('/vendor/leaflet', express.static(LEAFLET_ROOT))

// The detail template already renders the frontmatter `title` as the page <h1>.
// Every page body also opens with a `# Title` heading (nice when reading the raw
// .md), which would render a second, duplicate <h1> after the meta badges —
// strip that leading H1 so the title isn't shown twice.
function stripLeadingH1(text: string): string {
  return text.replace(/^\s*#\s+.*(\r?\n)+/, '')
}

function processWikilinks(text: string, prefix = ''): string {
  return text
    .replace(/\[\[([^\]|]+?)\\?\|([^\]]+)\]\]/g, (_, slug, label) => `[${label}](${prefix}/${encodeURIComponent(slug.trim())})`)
    .replace(/\[\[([^\]]+)\]\]/g, (_, slug) => `[${slug}](${prefix}/${encodeURIComponent(slug.trim())})`)
}

async function serveWikiPage(
  slug: string,
  nav: 'ru' | 'en',
  res: express.Response,
  noteState?: NoteState,
): Promise<void> {
  const pages = await loadWikiPages()
  const slugLower = slug.toLowerCase()
  const page = pages.find(p => p.slug.toLowerCase() === slugLower)
  if (!page) { res.status(404).send(`Page not found: ${esc(slug)}`); return }

  const enPath = page.filePath.replace(/\.md$/, '.en.md')
  let hasEn = false
  try { await fs.access(enPath); hasEn = true } catch {}

  const effectiveLang = (nav === 'en' && hasEn) ? 'en' : 'ru'
  const filePath = effectiveLang === 'en' ? enPath : page.filePath

  const raw = await fs.readFile(filePath, 'utf-8')
  const { content, data } = matter(raw)
  const prefix = wikiPrefix(nav)
  const bodyHtml = marked.parse(processWikilinks(stripLeadingH1(content), prefix)) as string
  const displayTitle = (data.title as string) || page.title

  res.send(renderDetailPage(page, bodyHtml, { current: effectiveLang, nav, slug, hasEn }, displayTitle, noteState, pages))
}

// ── Async handlers ───────────────────────────────────────────────────────────
// Express 4 does not look at the promise an async handler returns: a rejection
// there is an unhandled one, and Node ends the process on it. Every async route
// goes through this, so a failure becomes a 500 for one request instead.

type AsyncHandler = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) => Promise<void>

const safe = (fn: AsyncHandler): express.RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next) }

// ── Visitor notes ────────────────────────────────────────────────────────────
// One endpoint for every page: the slug travels in the form body. Post/Redirect/Get
// on success so a refresh cannot send the note twice; on failure the page is
// re-rendered with the form open and the typed text preserved.

app.post('/note', express.urlencoded({ extended: false, limit: '32kb' }), safe(async (req, res) => {
  if (!notesEnabled()) { res.status(404).send('Not found'); return }

  const body = (req.body ?? {}) as Record<string, unknown>
  const nav: 'ru' | 'en' = body.lang === 'en' ? 'en' : 'ru'
  const slug = String(body.slug ?? '')

  const pages = await loadWikiPages()
  const page = pages.find(p => p.slug.toLowerCase() === slug.toLowerCase())
  if (!page || page.type !== 'place') { res.status(400).send('Bad request'); return }

  const check = validateNote(body, req.ip ?? 'unknown')
  if (!check.ok) {
    await serveWikiPage(page.slug, nav, res, { status: 'err', code: check.code, values: check.values })
    return
  }

  try {
    await sendNote({
      page,
      displayTitle: page.title,
      lang: nav,
      values: check.values,
      ip: req.ip ?? 'unknown',
      userAgent: String(req.get('user-agent') ?? ''),
    })
    res.redirect(303, `${wikiUrl(page.slug, nav)}?note=ok`)
  } catch (err) {
    console.error('[note] send failed:', err)
    await serveWikiPage(page.slug, nav, res, { status: 'err', code: 'mail', values: check.values })
  }
}))

// `?note=ok` after the redirect that follows a successful submission.
function noteBanner(req: express.Request): NoteState | undefined {
  return req.query.note === 'ok' ? { status: 'ok' } : undefined
}

// ── Search in the text of the pages ──────────────────────────────────────────
// The map's search box matches names in the browser; for the page bodies it asks
// here (see search.ts). Registered before `/:slug`, so `search` is not a page slug.
const textSearch = (lang: 'ru' | 'en'): express.RequestHandler => safe(async (req, res) => {
  res.json(await searchPages(lang, typeof req.query.q === 'string' ? req.query.q : ''))
})

// ── EN routes (must come before /:slug to avoid /en being captured as slug) ──

app.get('/en/about', (_req, res) => res.send(renderAboutPage('en')))
app.get('/en/search', textSearch('en'))

app.get('/en', safe(async (_req, res) => {
  const pages = await loadWikiPages()
  res.send(renderPage(pages, 'en'))
}))

// `req.params.slug` arrives already percent-decoded by Express. Decoding it a
// second time threw on any slug holding a literal `%` — `/%25` — and, inside an
// async handler, took the process down with it.
app.get('/en/:slug', safe(async (req, res) => {
  await serveWikiPage(req.params.slug, 'en', res, noteBanner(req))
}))

// ── RU routes ────────────────────────────────────────────────────────────────

app.get('/about', (_req, res) => res.send(renderAboutPage('ru')))
app.get('/search', textSearch('ru'))

app.get('/', safe(async (_req, res) => {
  const pages = await loadWikiPages()
  res.send(renderPage(pages, 'ru'))
}))

app.get('/:slug', safe(async (req, res) => {
  await serveWikiPage(req.params.slug, 'ru', res, noteBanner(req))
}))

// Last: whatever a handler threw or rejected with. A malformed percent-escape in
// the URL (`/%E0`) is reported by Express itself as a 400 and keeps that status;
// everything else is ours and is a 500. The detail goes to the log only — Express's
// default handler would print a stack trace into the response.
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = Number((err as { status?: unknown } | null)?.status)
  if (status >= 400 && status < 500) { res.status(status).send('Bad request'); return }
  console.error(`[error] ${req.method} ${req.path}:`, err)
  if (res.headersSent) { res.end(); return }
  res.status(500).send('Server error')
})

app.listen(PORT, () => {
  console.log(`Running at http://localhost:${PORT}`)
  loadWikiPages()
    .then(pages => {
      console.log(`Wiki cache warm: ${pages.length} pages`)
      return warmSearch()
    })
    .then(docs => console.log(textSearchEnabled()
      ? `Search index warm: ${docs} texts`
      : 'Text search is off (TEXT_SEARCH): no index built'))
    .catch(err => console.error('[warm]', err))
})
