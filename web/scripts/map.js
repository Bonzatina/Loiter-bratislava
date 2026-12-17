const { pages: allPages, routes, colors, domainColors, legendTypes, legendColors, lang, ui, directions } = window.DATA

// District pages carry no coordinates of their own — their marker sits at the
// centroid of the places belonging to the district (place.district === district.slug).
// A district with a single place is nudged slightly north so the two markers don't overlap.
allPages.forEach(r => {
  if (r.type !== 'district' || r.coords) return
  const pts = allPages.filter(p => p.coords && p.district === r.slug)
  if (!pts.length) return
  const lat = pts.reduce((s, p) => s + p.coords[0], 0) / pts.length
  const lng = pts.reduce((s, p) => s + p.coords[1], 0) / pts.length
  r.coords = pts.length === 1 ? [lat + 0.0015, lng] : [lat, lng]
})

const mappable = allPages.filter(p => p.coords)
const wikiBase = lang === 'en' ? '/en' : ''
const mapBase  = lang === 'en' ? '/en' : '/'
function pageTitle(p) { return (lang === 'en' && p.enTitle) ? p.enTitle : p.title }

let searchQuery = ''
/** Page by slug — the answers of the text search name their pages this way. */
const pageBySlug = new Map(allPages.map(p => [p.slug, p]))

// State of the search in page text — see «Search in the text of the pages» below.
const TEXT_SEARCH_MIN = 3
const TEXT_SEARCH_DELAY_MS = 250
/** The last answer, and the query it answers. `slugs` lets the map light up its markers. */
let textSearch = { q: '', hits: [], more: false, slugs: new Set() }
let textSearchTimer = null
/** True from the moment a query is scheduled until its answer (or failure) arrives. */
let textSearchPending = false

function norm(s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') }

function matchesQuery(p, q) {
  const needle = norm(q)
  if (norm(p.title || '').includes(needle)) return true
  if (p.enTitle && norm(p.enTitle).includes(needle)) return true
  if (p.tags && p.tags.some(t => norm(String(t)).includes(needle))) return true
  if (p.district && norm(p.district).includes(needle)) return true
  if (p.quarter && norm(p.quarter).includes(needle)) return true
  return false
}

const map = L.map('map', { boxZoom: false }).setView([48.1447, 17.1098], 13)
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map)

const activeTypes = new Set(legendTypes)
function isVisible(type, domain) {
  if (type === 'railway' || type === 'ferry') return activeTypes.has('transport')
  if (type === 'place') {
    if (domain) {
      for (const d of domain.split(',').map(s => s.trim())) {
        if (legendTypes.includes(d) && d !== 'sights') return activeTypes.has(d)
      }
    }
    return activeTypes.has('sights')
  }
  return activeTypes.has(type)
}

function placeRadius(zoom) {
  if (zoom <= 10) return 4.4
  if (zoom <= 12) return 5.5
  return 7.7
}
function markerRadius(p) {
  if (p.type === 'district') return 9
  if (p.type === 'place' || p.type === 'ferry' || p.type === 'railway') return placeRadius(map.getZoom())
  return 8.8
}

// «Маршрут» in a popup: out to Google Maps, from wherever the reader is to this
// point. The link carries the point only — Google finds the reader itself, so no
// position of theirs passes through this page. The address and the page types that
// get the link both come from the server (routes.ts, constants.ts).
function directionsLink(coords) {
  return `<a href="${directions.prefix}${encodeURIComponent(coords[0] + ',' + coords[1])}"` +
    ` target="_blank" rel="noopener noreferrer" title="${ui.directionsTitle}">${ui.directions} ↗</a>`
}

// The foot of a popup: «Открыть» at the left edge and «Маршрут» at the right, apart
// enough that a thumb aiming at one does not land on the other.
function popupLinks(openLink, coords) {
  return `<span class="popup-links">${openLink}${coords ? directionsLink(coords) : ''}</span>`
}

const routeLayers = []

routes.forEach(r => {
  const line = L.polyline(r.points, {
    color: colors[r.type] ?? '#888',
    opacity: 0.35,
    weight: 3,
    dashArray: r.type === 'ferry' ? '8, 5' : null,
  }).addTo(map)
  routeLayers.push({ layer: line, type: r.type, isLine: true, slug: r.slug })

  if (r.type === 'railway') {
    const color = colors.railway
    const opts = { radius: placeRadius(map.getZoom()), color, fillColor: color, fillOpacity: 0.8, weight: 1.5 }
    const start = r.points[0]
    const end   = r.points[r.points.length - 1]
    const m1 = L.circleMarker(start, opts).addTo(map)
      .bindPopup(`<strong>${r.slug}</strong><br><small>${ui.startStation}</small>${popupLinks(`<a href="${wikiBase}/${encodeURIComponent(r.slug)}">${ui.open}</a>`, start)}`)
    const m2 = L.circleMarker(end, opts).addTo(map)
      .bindPopup(`<strong>${r.slug}</strong><br><small>${ui.terminus}: ${r.terminus}</small>${popupLinks(`<a href="${wikiBase}/${encodeURIComponent(r.slug)}">${ui.open}</a>`, end)}`)
    routeLayers.push({ layer: m1, type: r.type, isLine: false, slug: r.slug })
    routeLayers.push({ layer: m2, type: r.type, isLine: false, slug: r.slug })
  }

  if (r.type === 'ferry') {
    const color = colors.ferry
    const page = allPages.find(p => p.slug === r.slug)
    const opts = { radius: placeRadius(map.getZoom()), color, fillColor: color, fillOpacity: 0.8, weight: 1.5 }
    r.points.forEach(pt => {
      const popup = page
        ? `<strong>${pageTitle(page)}</strong><br><small>ferry</small>${popupLinks(`<a href="${wikiBase}/${encodeURIComponent(page.slug)}">${ui.open}</a>`, pt)}`
        : `<strong>${r.slug}</strong><br><small>${ui.terminus}: ${r.terminus}</small>`
      const m = L.circleMarker(pt, opts).addTo(map).bindPopup(popup)
      routeLayers.push({ layer: m, type: r.type, isLine: false, slug: r.slug })
    })
  }
})

// ── Markers ───────────────────────────────────────────────────────────────

function resolveDomainColor(domain) {
  if (!domain || !domainColors) return null
  for (const d of domain.split(',').map(s => s.trim())) {
    if (domainColors[d]) return domainColors[d]
  }
  return null
}

const markerObjects = mappable.map(p => {
  const domainColor = p.type === 'place' ? resolveDomainColor(p.domain) : null
  const color = domainColor || colors[p.type] || '#666'
  const marker = L.circleMarker(p.coords, {
    radius: markerRadius(p),
    color, fillColor: color, fillOpacity: 0.8, weight: 1.5,
  })
  .addTo(map)
  .bindPopup(
    `<strong>${pageTitle(p)}</strong><br>` +
    `<small>${p.type}${p.quarter ? ' · ' + p.quarter : ''}</small>` +
    popupLinks(
      `<a href="${wikiBase}/${encodeURIComponent(p.slug)}">${ui.open}</a>`,
      directions.types.includes(p.type) ? p.coords : null,
    )
  )
  return { marker, page: p, baseColor: color, drawn: true }
})

// ── Type visibility + marker sync ────────────────────────────────────────

// A marker that is filtered out — by a legend button, or by a search it does not
// match — is TAKEN OFF the map, not made transparent. An invisible marker still
// caught the mouse: the cursor turned into a pointer over an empty patch of map,
// and a click there opened the popup of something the reader had just switched off.
//
// Dimming is kept for one case only, the box selection: there the markers outside
// the box stay as grey context, because the box itself is drawn among them.

/** Puts a layer on the map or takes it off. True when it had to be added. */
function setOnMap(layer, on) {
  const there = map.hasLayer(layer)
  if (on && !there) { layer.addTo(map); return true }
  if (!on && there) map.removeLayer(layer)
  return false
}

function syncMarkers() {
  let added = false

  routeLayers.forEach(({ layer, type, isLine, slug }) => {
    let on = isVisible(type)
    if (on && searchQuery) {
      const page = pageBySlug.get(slug)
      on = page ? isFound(page) : slug.toLowerCase().includes(searchQuery.toLowerCase())
    }
    if (setOnMap(layer, on)) added = true
    if (on) layer.setStyle(isLine ? { opacity: 0.35 } : { opacity: 1, fillOpacity: 0.8 })
  })

  const bounds = selectionActive && selectionRect ? selectionRect.getBounds() : null
  markerObjects.forEach(({ marker, page: p, baseColor, drawn }) => {
    // `drawn` is false for a page whose route line stands in for its marker.
    const on = drawn && isVisible(p.type, p.domain) && (!searchQuery || isFound(p))
    if (setOnMap(marker, on)) added = true
    if (!on) return
    if (bounds) {
      const inside = bounds.contains(L.latLng(p.coords[0], p.coords[1]))
      marker.setStyle({
        color:       inside ? baseColor : '#999',
        fillColor:   inside ? baseColor : '#bbb',
        fillOpacity: inside ? 0.8 : 0.18,
        opacity:     inside ? 1   : 0.35,
      })
    } else {
      marker.setStyle({ color: baseColor, fillColor: baseColor, fillOpacity: 0.8, opacity: 1 })
    }
  })

  if (added) restack()
}

// A layer put back on the map lands on top of everything. Left like that, the
// large district circles would cover the places inside them after one click on the
// legend. So the order is restored from the bottom up: route lines, then districts,
// then quarters — places and stops stay above, where a click can reach them.
function restack() {
  const back = type => markerObjects.forEach(({ marker, page: p }) => {
    if (p.type === type && map.hasLayer(marker)) marker.bringToBack()
  })
  back('quarter')
  back('district')
  routeLayers.forEach(({ layer, isLine }) => { if (isLine && map.hasLayer(layer)) layer.bringToBack() })
}

function syncMarkerSizes() {
  markerObjects.forEach(({ marker, page: p }) => {
    if (p.type === 'place' || p.type === 'ferry' || p.type === 'railway')
      marker.setStyle({ radius: placeRadius(map.getZoom()) })
  })
  routeLayers.forEach(({ layer, type, isLine }) => {
    if (!isLine && (type === 'ferry' || type === 'railway')) layer.setStyle({ radius: placeRadius(map.getZoom()) })
  })
}
map.on('zoomend', syncMarkerSizes)

// ── List rendering ────────────────────────────────────────────────────────

function pills(items, cls) {
  return items.map(p =>
    `<a class="pill ${cls}" href="${wikiBase}/${encodeURIComponent(p.slug)}">${pageTitle(p)}</a>`
  ).join('')
}

function section(title, items, cls) {
  if (!items.length) return ''
  return `<h2>${title} <span class="count">${items.length}</span></h2>
    <div class="pill-list">${pills(items, cls)}</div>`
}

function renderList(visible, opts = {}) {
  const byType = t => visible.filter(p => p.type === t)
  const quarters = byType('quarter')
  const byDistrict = {}
  quarters.forEach(p => {
    const k = p.district || '—'
    ;(byDistrict[k] = byDistrict[k] || []).push(p)
  })
  const visibleDistricts = new Set(visible.filter(p => p.coords).map(p => p.district).filter(Boolean))
  const concepts = opts.searchMode
    ? byType('concept')
    : allPages.filter(p => p.type === 'concept' && (!p.district || visibleDistricts.has(p.district)))
  const people = opts.searchMode
    ? byType('person')
    : allPages.filter(p => p.type === 'person')
  let html = section(ui.districts, byType('district'), 'district')
  html += section(ui.concepts, concepts, 'concept')
  if (quarters.length) {
    html += `<h2>${ui.quarters} <span class="count">${quarters.length}</span></h2>`
    Object.entries(byDistrict).sort().forEach(([dist, items]) => {
      html += `<h3>${dist}</h3><div class="pill-list">${pills(items, 'quarter')}</div>`
    })
  }
  html += section(ui.places, byType('place'), 'place')
  if (isVisible('railway') || opts.searchMode) html += section(ui.railways, byType('railway'), 'railway')
  if (isVisible('ferry')   || opts.searchMode) html += section(ui.ferries,  byType('ferry'),   'ferry')
  html += section(ui.people, people, 'person')
  if (!html) html = `<p class="hint">${ui.noItems}</p>`
  document.getElementById('list-content').innerHTML = html
}

// ── State ─────────────────────────────────────────────────────────────────

let selectionActive    = false
let drawModeEnabled    = false
let isSelecting        = false
let startPoint         = null
let selectionRect      = null
let dimOverlay         = null
let drawBtn            = null
let highlightedMarker  = null

function clearHighlight() {
  if (!highlightedMarker) return
  const { marker, page: p, baseColor } = highlightedMarker
  marker.setStyle({ radius: markerRadius(p), weight: 1.5, color: baseColor, fillColor: baseColor, fillOpacity: 0.8, opacity: 1 })
  highlightedMarker = null
}

// ── Viewport update ───────────────────────────────────────────────────────

const noCoords = allPages.filter(p => !p.coords)

function update() {
  if (selectionActive || searchQuery) return
  const bounds = map.getBounds()
  const inBounds = mappable.filter(p =>
    bounds.contains(L.latLng(p.coords[0], p.coords[1])) && isVisible(p.type, p.domain)
  )
  renderList([...inBounds, ...noCoords.filter(p => isVisible(p.type, p.domain))])
}
map.on('moveend zoomend', update)

// ── Apply / clear selection ───────────────────────────────────────────────

function applySelection(bounds) {
  selectionActive = true
  drawModeEnabled = false

  if (dimOverlay) map.removeLayer(dimOverlay)
  const sw = bounds.getSouthWest()
  const ne = bounds.getNorthEast()
  dimOverlay = L.polygon(
    [
      [[-90,-360],[-90,360],[90,360],[90,-360]],
      [[sw.lat,sw.lng],[sw.lat,ne.lng],[ne.lat,ne.lng],[ne.lat,sw.lng]],
    ],
    { weight: 0, fillColor: '#000', fillOpacity: 0.28, interactive: false }
  ).addTo(map)

  syncMarkers()
  const visible = markerObjects
    .filter(({ page: p }) => isVisible(p.type, p.domain) && bounds.contains(L.latLng(p.coords[0], p.coords[1])))
    .map(({ page }) => page)
  renderList([...visible, ...noCoords.filter(p => isVisible(p.type, p.domain))])
  syncDrawBtn()
  saveState()
}

function clearSelection() {
  if (selectionRect) { map.removeLayer(selectionRect); selectionRect = null }
  if (dimOverlay)    { map.removeLayer(dimOverlay);    dimOverlay = null }
  selectionActive = false
  drawModeEnabled = false
  syncMarkers()
  update()
  syncDrawBtn()
  saveState()
}

function syncDrawBtn() {
  if (!drawBtn) return
  if (selectionActive) {
    drawBtn.textContent = ui.clearSel
    drawBtn.classList.add('active')
  } else if (drawModeEnabled) {
    drawBtn.textContent = ui.drawActive
    drawBtn.classList.add('active')
  } else {
    drawBtn.textContent = ui.drawIdle
    drawBtn.classList.remove('active')
  }
}

// ── Drawing helpers ───────────────────────────────────────────────────────

function startDrawing(latLng) {
  isSelecting = true
  startPoint  = latLng
  map.dragging.disable()
}

function updateRect(endLatLng) {
  const bounds = L.latLngBounds(startPoint, endLatLng)
  if (selectionRect) { selectionRect.setBounds(bounds) }
  else {
    selectionRect = L.rectangle(bounds, {
      color: '#1565c0', weight: 1.5, dashArray: '6 4', fillOpacity: 0.07, interactive: false,
    }).addTo(map)
  }
}

function finishDrawing() {
  isSelecting = false
  map.dragging.enable()
  if (selectionRect) applySelection(selectionRect.getBounds())
}

// ── Desktop: Shift+drag or drawMode+drag ──────────────────────────────────

const container = map.getContainer()

container.addEventListener('mousedown', e => {
  if (!e.shiftKey && !drawModeEnabled) return
  if (selectionActive) return
  e.preventDefault()
  startDrawing(map.containerPointToLatLng([e.offsetX, e.offsetY]))
})

document.addEventListener('mousemove', e => {
  if (!isSelecting) return
  const r = container.getBoundingClientRect()
  updateRect(map.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]))
})

document.addEventListener('mouseup', () => {
  if (!isSelecting) return
  finishDrawing()
})

// ── Mobile: touch events when drawMode active ─────────────────────────────

container.addEventListener('touchstart', e => {
  if (!drawModeEnabled || selectionActive) return
  e.preventDefault()
  const t = e.touches[0]
  const r = container.getBoundingClientRect()
  startDrawing(map.containerPointToLatLng([t.clientX - r.left, t.clientY - r.top]))
}, { passive: false })

container.addEventListener('touchmove', e => {
  if (!isSelecting) return
  e.preventDefault()
  const t = e.touches[0]
  const r = container.getBoundingClientRect()
  updateRect(map.containerPointToLatLng([t.clientX - r.left, t.clientY - r.top]))
}, { passive: false })

container.addEventListener('touchend', () => {
  if (!isSelecting) return
  finishDrawing()
})

// Clear on plain map click / Escape
map.on('click', e => {
  if (e.originalEvent.shiftKey || drawModeEnabled) return
  clearHighlight()
  if (selectionActive) clearSelection()
})

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (isSelecting) { isSelecting = false; map.dragging.enable() }
    clearHighlight()
    if (selectionActive || drawModeEnabled) clearSelection()
  }
})

// ── Draw mode button (works on both desktop and mobile) ───────────────────

const drawCtrl = L.control({ position: 'topright' })
drawCtrl.onAdd = () => {
  drawBtn = L.DomUtil.create('button', 'draw-btn')
  syncDrawBtn()
  L.DomEvent.on(drawBtn, 'click', () => {
    if (selectionActive || drawModeEnabled) { clearSelection() }
    else { drawModeEnabled = true; syncDrawBtn() }
  })
  L.DomEvent.disableClickPropagation(drawBtn)
  L.DomEvent.disableScrollPropagation(drawBtn)
  return drawBtn
}
drawCtrl.addTo(map)

// ── User geolocation ─────────────────────────────────────────────────────

let userMarker    = null
let userAccCircle = null
let watchId       = null
let locateBtn     = null
let locateState   = 'idle'  // 'idle' | 'locating' | 'located'

function syncLocateBtn() {
  if (!locateBtn) return
  locateBtn.classList.toggle('locating', locateState === 'locating')
  locateBtn.classList.toggle('located',  locateState === 'located')
  if (locateState === 'idle')     locateBtn.textContent = ui.whereAmI
  if (locateState === 'locating') locateBtn.textContent = ui.locating
  if (locateState === 'located')  locateBtn.textContent = ui.iAmHere
}

function setUserPosition(lat, lng, accuracy) {
  const latlng = L.latLng(lat, lng)
  if (userMarker) {
    userMarker.setLatLng(latlng)
    userAccCircle.setLatLng(latlng).setRadius(accuracy)
  } else {
    userAccCircle = L.circle(latlng, {
      radius: accuracy,
      color: '#1565c0', weight: 1,
      fillColor: '#1565c0', fillOpacity: 0.08,
      interactive: false,
    }).addTo(map)
    userMarker = L.circleMarker(latlng, {
      radius: 9, color: '#fff', weight: 2.5,
      fillColor: '#1565c0', fillOpacity: 1,
      interactive: false,
    }).addTo(map)
  }
  if (locateState === 'locating') map.flyTo(latlng, Math.max(map.getZoom(), 13), { duration: 1 })
  locateState = 'located'
  syncLocateBtn()
}

function onLocateError() {
  if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null }
  locateState = 'idle'
  syncLocateBtn()
}

const locateCtrl = L.control({ position: 'bottomright' })
locateCtrl.onAdd = () => {
  locateBtn = L.DomUtil.create('button', 'locate-btn')
  syncLocateBtn()
  L.DomEvent.on(locateBtn, 'click', () => {
    if (!navigator.geolocation) {
      alert(ui.noGeo)
      return
    }
    if (locateState === 'located') {
      map.flyTo(userMarker.getLatLng(), Math.max(map.getZoom(), 13), { duration: 1 })
      return
    }
    if (locateState === 'locating') return
    locateState = 'locating'
    syncLocateBtn()
    if (watchId !== null) navigator.geolocation.clearWatch(watchId)
    watchId = navigator.geolocation.watchPosition(
      pos => setUserPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
      onLocateError,
      { enableHighAccuracy: true, timeout: 10000 }
    )
  })
  L.DomEvent.disableClickPropagation(locateBtn)
  L.DomEvent.disableScrollPropagation(locateBtn)
  return locateBtn
}
locateCtrl.addTo(map)

// ── Help tooltip ──────────────────────────────────────────────────────────

const helpCtrl = L.control({ position: 'bottomleft' })
helpCtrl.onAdd = () => {
  const div = L.DomUtil.create('div')
  div.innerHTML = `<div class="map-help" style="
    background:rgba(255,255,255,0.88);padding:10px 14px;border-radius:6px;
    font-size:0.76rem;line-height:1.55;max-width:210px;color:#333;
    box-shadow:0 1px 5px rgba(0,0,0,0.18)">
    <strong style="font-size:0.8rem">${ui.helpNavTitle}</strong><br>
    ${ui.helpNavBody}<br><br>
    <strong style="font-size:0.8rem">${ui.helpSelTitle}</strong><br>
    <em>${ui.helpDesktop}</em> <kbd style="background:#eee;padding:1px 5px;border-radius:3px;border:1px solid #ccc">Shift</kbd> + drag.<br>
    <em>${ui.helpMobile}</em> ${ui.helpMobileHint}<br>
    Click / <kbd style="background:#eee;padding:1px 5px;border-radius:3px;border:1px solid #ccc">Esc</kbd> ${ui.helpEsc}
  </div>`
  L.DomEvent.disableClickPropagation(div)
  return div
}
helpCtrl.addTo(map)

// ── Legend type filter buttons ────────────────────────────────────────────

document.querySelectorAll('.legend-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.type
    if (activeTypes.has(type)) {
      if (activeTypes.size === 1) return  // keep at least one active
      activeTypes.delete(type)
      btn.classList.add('off')
    } else {
      activeTypes.add(type)
      btn.classList.remove('off')
    }
    syncMarkers()
    if (selectionActive) {
      const bounds = selectionRect.getBounds()
      const visible = markerObjects
        .filter(({ page: p }) => isVisible(p.type, p.domain) && bounds.contains(L.latLng(p.coords[0], p.coords[1])))
        .map(({ page }) => page)
      renderList([...visible, ...noCoords.filter(p => isVisible(p.type, p.domain))])
    } else {
      update()
    }
    saveState()
  })
})

// ── State persistence (survives Back navigation) ──────────────────────────

const STATE_KEY = 'bratislava_map_state_v1'

function saveState() {
  const c = map.getCenter()
  const state = {
    lat: c.lat, lng: c.lng, zoom: map.getZoom(),
    activeTypes: [...activeTypes],
    sel: selectionRect ? (() => {
      const b = selectionRect.getBounds()
      const sw = b.getSouthWest(), ne = b.getNorthEast()
      return { swLat: sw.lat, swLng: sw.lng, neLat: ne.lat, neLng: ne.lng }
    })() : null,
  }
  sessionStorage.setItem(STATE_KEY, JSON.stringify(state))
}

function restoreState() {
  let state
  try { state = JSON.parse(sessionStorage.getItem(STATE_KEY) || '') } catch { return false }
  if (!state) return false
  map.setView([state.lat, state.lng], state.zoom, { animate: false })
  if (state.activeTypes) {
    activeTypes.clear()
    state.activeTypes.forEach(t => activeTypes.add(t))
    document.querySelectorAll('.legend-btn').forEach(btn => {
      btn.classList.toggle('off', !activeTypes.has(btn.dataset.type))
    })
  }
  if (state.sel) {
    const { swLat, swLng, neLat, neLng } = state.sel
    const bounds = L.latLngBounds([swLat, swLng], [neLat, neLng])
    selectionRect = L.rectangle(bounds, {
      color: '#1565c0', weight: 1.5, dashArray: '6 4', fillOpacity: 0.07, interactive: false,
    }).addTo(map)
    applySelection(bounds)
    return true
  }
  return false
}

map.on('moveend zoomend', saveState)

const wasRestored = restoreState()

// ── Search ────────────────────────────────────────────────────────────────

function applySearch(q) {
  const wasSearching = Boolean(searchQuery)
  searchQuery = q.trim()
  // The results are under the map, which fills the screen: the first character
  // typed would otherwise change a list nobody can see. Once, when a search
  // begins — not on every keystroke, and not if the reader has scrolled since.
  //
  // `searching` on <body> holds the page at least a screen tall below the box (see
  // map.css). Without it every keystroke made the screen jump: the list is rebuilt
  // shorter, the page loses its height, and the browser snaps back up to the map.
  document.body.classList.toggle('searching', Boolean(searchQuery))
  if (searchQuery && !wasSearching) {
    const wrap = document.querySelector('.search-wrap')
    if (wrap && wrap.scrollIntoView) wrap.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const clearBtn = document.getElementById('search-clear')
  if (clearBtn) clearBtn.style.display = searchQuery ? '' : 'none'

  // First, so that markers and list are drawn knowing an answer is on its way.
  searchInText(searchQuery)

  if (!searchQuery) {
    syncMarkers()
    if (selectionActive && selectionRect) {
      const bounds = selectionRect.getBounds()
      const visible = markerObjects
        .filter(({ page: p }) => isVisible(p.type, p.domain) && bounds.contains(L.latLng(p.coords[0], p.coords[1])))
        .map(({ page }) => page)
      renderList([...visible, ...noCoords.filter(p => isVisible(p.type, p.domain))])
    } else {
      update()
    }
    return
  }

  syncMarkers()
  renderSearchResults()
}

/** The list in search mode: matches by name, then — once they arrive — by text. */
function renderSearchResults() {
  const byName = allPages.filter(p => matchesQuery(p, searchQuery))
  renderList(byName, { searchMode: true })
  if (!textAnswerFits()) return

  // A page already listed for its name is not listed again for its text.
  const named = new Set(byName.map(p => p.slug))
  const hits = textSearch.hits.filter(h => !named.has(h.slug) && pageBySlug.has(h.slug))
  if (!hits.length) return
  const items = hits.map(h => {
    const p = pageBySlug.get(h.slug)
    return `<li><a href="${wikiBase}/${encodeURIComponent(p.slug)}">${pageTitle(p)}</a>` +
      `<p>${h.snippet}</p></li>`
  }).join('')
  const el = document.getElementById('list-content')
  // renderList wrote «нет объектов» when nothing matched by name; with matches in
  // the text that line would be false.
  if (!byName.length) el.innerHTML = ''
  el.insertAdjacentHTML('beforeend',
    `<h2>${ui.inText} <span class="count">${hits.length}</span></h2>` +
    `<ul class="text-hits">${items}</ul>` +
    (textSearch.more ? `<p class="hint">${ui.inTextMore}</p>` : ''))
}

// ── Search in the text of the pages ───────────────────────────────────────
// Names, tags and areas are matched right here against the page list. The page
// BODIES are not in the browser — shipping them would cost megabytes before the
// first keystroke — so for those the query goes to the server (src/search.ts),
// which answers with the pages that mention it and a fragment around the match.
//
// Asked only after a pause in typing and only for three characters or more. An
// answer that comes back for a query the reader has already changed is dropped.

// Whether the answer in hand may be shown for what is in the box now. For the very
// query it answers, always. And while the answer to a longer or shorter version of
// it is on its way: «гро» → «гроп» would otherwise blank the results for a quarter
// of a second after every letter, only to bring nearly the same ones back.
function textAnswerFits() {
  if (!textSearch.q || searchQuery.length < TEXT_SEARCH_MIN) return false
  if (textSearch.q === searchQuery) return true
  return textSearchPending && (searchQuery.startsWith(textSearch.q) || textSearch.q.startsWith(searchQuery))
}

function searchInText(q) {
  clearTimeout(textSearchTimer)
  textSearchPending = false
  // Switched off on the server (TEXT_SEARCH=off): names, tags and areas still match.
  if (window.DATA.textSearch === false) return
  if (q.length < TEXT_SEARCH_MIN || typeof fetch !== 'function') return
  if (q === textSearch.q) return   // already answered: back to a query just seen
  textSearchPending = true
  textSearchTimer = setTimeout(() => {
    fetch(`${wikiBase}/search?q=${encodeURIComponent(q)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data || q !== searchQuery) return
        textSearchPending = false
        textSearch = { q, hits: data.hits, more: data.more, slugs: new Set(data.hits.map(h => h.slug)) }
        syncMarkers()
        renderSearchResults()
      })
      // Offline, or the server is restarting: names still work. Said in the console
      // rather than swallowed, so a real fault in the code above is not hidden too.
      .catch(err => {
        if (q === searchQuery) { textSearchPending = false; syncMarkers(); renderSearchResults() }
        console.warn('[search] text search failed:', err)
      })
  }, TEXT_SEARCH_DELAY_MS)
}

/** Whether a page counts as found: by name, or by the text answer for this query. */
function isFound(p) {
  return matchesQuery(p, searchQuery) || (textAnswerFits() && textSearch.slugs.has(p.slug))
}

const searchInput = document.getElementById('search-input')
const searchClearBtn = document.getElementById('search-clear')

if (searchInput) {
  searchInput.addEventListener('input', e => applySearch(e.target.value))
}
if (searchClearBtn) {
  searchClearBtn.addEventListener('click', () => {
    if (searchInput) { searchInput.value = ''; searchInput.focus() }
    applySearch('')
  })
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && searchQuery) {
    if (searchInput) searchInput.value = ''
    applySearch('')
  }
})

// ── Highlight marker from "Показать на карте" ─────────────────────────────

const highlightSlug = new URLSearchParams(location.search).get('highlight')
if (highlightSlug) {
  history.replaceState(null, '', mapBase)
  const found = markerObjects.find(m => m.page.slug === highlightSlug)
  if (found) {
    clearHighlight()
    const { marker, page: p, baseColor } = found
    const baseRadius = markerRadius(p)
    map.setView(p.coords, map.getZoom(), { animate: false })
    // «Показать на карте» must show the marker even when a legend filter restored
    // from the last visit has taken its kind off the map.
    if (found.drawn && !map.hasLayer(marker)) marker.addTo(map)
    marker.setStyle({ radius: baseRadius + 6, weight: 3, color: '#fff', fillColor: baseColor, fillOpacity: 1 })
    highlightedMarker = found
  }
} else if (!wasRestored) {
  update()
}
