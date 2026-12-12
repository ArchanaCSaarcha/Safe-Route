import { useRef, useState } from 'react'

const TILE_SIZE = 256
const MIN_ZOOM = 3
const MAX_ZOOM = 18

function clampLat(lat) {
  return Math.max(-85.0511, Math.min(85.0511, lat))
}

function normalizeLng(lng) {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

function latLngToTile(lat, lng, zoom) {
  const n = 2 ** zoom
  const clampedLat = clampLat(lat)
  const latRad = (clampedLat * Math.PI) / 180
  const x = ((lng + 180) / 360) * n
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  return { x, y }
}

function tileToLatLng(x, y, zoom) {
  const n = 2 ** zoom
  const lng = normalizeLng((x / n) * 360 - 180)
  const rad = Math.PI - (2 * Math.PI * y) / n
  const lat = clampLat((180 / Math.PI) * Math.atan(Math.sinh(rad)))
  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  }
}

export default function LocationMapPicker({
  initialCenter,
  initialZoom = 16,
  pin,
  approximatePin,
  onPickLocation,
}) {
  const containerRef = useRef(null)
  const dragRef = useRef(null)
  const [viewCenter, setViewCenter] = useState(initialCenter)
  const [zoom, setZoom] = useState(initialZoom)
  const [dragging, setDragging] = useState(false)

  const n = 2 ** zoom
  const centerTile = latLngToTile(viewCenter.latitude, viewCenter.longitude, zoom)
  const baseX = Math.floor(centerTile.x)
  const baseY = Math.floor(centerTile.y)
  const offsetX = (baseX - centerTile.x) * TILE_SIZE
  const offsetY = (baseY - centerTile.y) * TILE_SIZE

  const tiles = []
  for (let row = -1; row <= 1; row += 1) {
    const tileY = baseY + row
    if (tileY < 0 || tileY >= n) continue
    for (let col = -2; col <= 2; col += 1) {
      const tileX = ((baseX + col) % n + n) % n
      tiles.push({
        key: `${zoom}-${tileX}-${tileY}-${col}`,
        src: `https://tile.openstreetmap.org/${zoom}/${tileX}/${tileY}.png`,
        left: offsetX + col * TILE_SIZE,
        top: offsetY + row * TILE_SIZE,
      })
    }
  }

  function getMarkerOffset(coords) {
    if (!coords) return null
    const tile = latLngToTile(coords.latitude, coords.longitude, zoom)
    return {
      x: (tile.x - centerTile.x) * TILE_SIZE,
      y: (tile.y - centerTile.y) * TILE_SIZE,
    }
  }

  const pinOffset = getMarkerOffset(pin)
  const approxOffset = !pin ? getMarkerOffset(approximatePin) : null

  function handlePointerDown(event) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startTile: centerTile,
      moved: false,
    }
    setDragging(true)
  }

  function handlePointerMove(event) {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true
    }
    if (!drag.moved) return
    const nextLatLng = tileToLatLng(
      drag.startTile.x - dx / TILE_SIZE,
      drag.startTile.y - dy / TILE_SIZE,
      zoom,
    )
    setViewCenter(nextLatLng)
  }

  function handlePointerUp(event) {
    const drag = dragRef.current
    dragRef.current = null
    setDragging(false)
    if (!drag || drag.moved || !containerRef.current) return

    const rect = containerRef.current.getBoundingClientRect()
    const clickX = event.clientX - rect.left - rect.width / 2
    const clickY = event.clientY - rect.top - rect.height / 2
    const picked = tileToLatLng(
      centerTile.x + clickX / TILE_SIZE,
      centerTile.y + clickY / TILE_SIZE,
      zoom,
    )
    onPickLocation(picked.latitude, picked.longitude)
  }

  function changeZoom(delta) {
    setZoom((current) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, current + delta)))
  }

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null
          setDragging(false)
        }}
        className={`relative h-60 w-full select-none overflow-hidden touch-none ${
          dragging ? 'cursor-grabbing' : 'cursor-crosshair'
        }`}
        aria-label="Interactive map to pick the exact hazard location"
      >
        {tiles.map((tile) => (
          <img
            key={tile.key}
            src={tile.src}
            alt=""
            draggable={false}
            style={{
              left: `calc(50% + ${tile.left}px)`,
              top: `calc(50% + ${tile.top}px)`,
              width: `${TILE_SIZE}px`,
              height: `${TILE_SIZE}px`,
            }}
            className="pointer-events-none absolute max-w-none select-none"
          />
        ))}

        {approxOffset && (
          <div
            style={{
              left: `calc(50% + ${approxOffset.x}px)`,
              top: `calc(50% + ${approxOffset.y}px)`,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-amber-600 bg-amber-400/30">
              <span className="h-3 w-3 rounded-full bg-amber-600 ring-2 ring-white" />
            </div>
          </div>
        )}

        {pinOffset && (
          <div
            style={{
              left: `calc(50% + ${pinOffset.x}px)`,
              top: `calc(50% + ${pinOffset.y}px)`,
            }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
          >
            <div className="flex flex-col items-center">
              <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-teal-700 text-xs font-bold text-white shadow-md">
                ●
              </span>
              <span className="h-2.5 w-0.5 bg-teal-800" />
            </div>
          </div>
        )}

        <div
          className="absolute right-2.5 top-2.5 z-10 flex flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => changeZoom(1)}
            className="px-2.5 py-1 text-base font-bold text-slate-700 hover:bg-slate-100"
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => changeZoom(-1)}
            className="border-t border-slate-200 px-2.5 py-1 text-base font-bold text-slate-700 hover:bg-slate-100"
            aria-label="Zoom out"
          >
            −
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-1.5 left-2 rounded bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-700 shadow-sm">
          Drag to pan · Click to drop pin
        </div>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute bottom-1.5 right-2 rounded bg-white/90 px-1.5 py-0.5 text-[10px] text-slate-600 hover:underline"
        >
          © OpenStreetMap
        </a>
      </div>
    </div>
  )
}
