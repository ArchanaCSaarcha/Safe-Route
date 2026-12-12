import { useCallback, useEffect, useState } from 'react'
import AuthPage from './components/AuthPage'
import LocationMapPicker from './components/LocationMapPicker'
import {
  HIGH_ACCURACY_METERS,
  MAX_AUTO_SAVE_ACCURACY_METERS,
  formatAccuracy,
  getBestCurrentPosition,
  reverseGeocode,
  searchPlaces,
} from './locationUtils'

const API_BASE = 'http://localhost:5000/api'
const API_URL = `${API_BASE}/hazards`
const AUTH_STORAGE_KEY = 'saferoute_auth'
const DEFAULT_MAP_CENTER = { latitude: 10.1632, longitude: 76.6413 }
const EMPTY_FORM = {
  title: '',
  category: 'Road Damage',
  severity: 'Medium',
  location: '',
  latitude: '',
  longitude: '',
  description: '',
  image: null,
}

function readStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.token && parsed?.user?.id) return parsed
  } catch {
    // Ignore corrupted storage
  }
  return null
}

function saveStoredAuth(authData) {
  if (!authData) {
    localStorage.removeItem(AUTH_STORAGE_KEY)
    return
  }
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authData))
}

function App() {
  const [auth, setAuth] = useState(readStoredAuth)
  const [authMode, setAuthMode] = useState('login')
  const [authPrompt, setAuthPrompt] = useState('')

  const [hazards, setHazards] = useState([])
  const [totalHazards, setTotalHazards] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(() => Boolean(readStoredAuth()?.token))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [locating, setLocating] = useState(false)
  const [locationNote, setLocationNote] = useState(null)
  const [locationAccuracy, setLocationAccuracy] = useState(null)
  const [approxCoords, setApproxCoords] = useState(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [mapCenter, setMapCenter] = useState(DEFAULT_MAP_CENTER)
  const [mapZoom, setMapZoom] = useState(15)
  const [mapFocusKey, setMapFocusKey] = useState(0)
  const [searchingPlace, setSearchingPlace] = useState(false)
  const [searchResults, setSearchResults] = useState([])

  const handleSessionExpired = useCallback(() => {
    saveStoredAuth(null)
    setAuth(null)
    setHazards([])
    setTotalHazards(0)
    setFormOpen(false)
    setEditingId(null)
    setAuthMode('login')
    setAuthPrompt('Your session expired. Please log in again.')
  }, [])

  const authToken = auth?.token || ''

  const loadHazards = useCallback(
    async (requestedPage = 1) => {
      if (!authToken) return
      setLoading(true)
      setError('')
      try {
        const response = await fetch(`${API_URL}?page=${requestedPage}&sort=newest`, {
          headers: { Authorization: `Bearer ${authToken}` },
        })
        if (response.status === 401) {
          handleSessionExpired()
          return
        }
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || data.message || 'Could not load reports.')
        setHazards(Array.isArray(data.hazards) ? data.hazards : [])
        setTotalHazards(data.totalHazards || 0)
        setTotalPages(Math.max(1, data.totalPages || 1))
        setPage(data.currentPage || requestedPage)
      } catch (requestError) {
        setError(`${requestError.message} Make sure the backend is running on port 5000.`)
      } finally {
        setLoading(false)
      }
    },
    [authToken, handleSessionExpired],
  )

  useEffect(() => {
    const token = auth?.token
    if (!token) return
    let cancelled = false

    async function loadProtectedHome() {
      try {
        const [meRes, hazardsRes] = await Promise.all([
          fetch(`${API_BASE}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}?page=1&sort=newest`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ])

        if (cancelled) return

        if (meRes.status === 401 || hazardsRes.status === 401) {
          handleSessionExpired()
          return
        }

        if (meRes.ok) {
          const meData = await meRes.json()
          if (!cancelled && meData?.user) {
            const refreshed = { token, user: meData.user }
            saveStoredAuth(refreshed)
            setAuth(refreshed)
          }
        }

        const data = await hazardsRes.json()
        if (!hazardsRes.ok) throw new Error(data.error || data.message || 'Could not load reports.')
        if (!cancelled) {
          setHazards(Array.isArray(data.hazards) ? data.hazards : [])
          setTotalHazards(data.totalHazards || 0)
          setTotalPages(Math.max(1, data.totalPages || 1))
          setPage(data.currentPage || 1)
          setError('')
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(`${requestError.message} Make sure the backend is running on port 5000.`)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadProtectedHome()
    return () => {
      cancelled = true
    }
  }, [auth?.token, handleSessionExpired])

  function resetLocationHelperState() {
    setLocationNote(null)
    setLocationAccuracy(null)
    setApproxCoords(null)
    setMapOpen(false)
    setSearchResults([])
  }

  function handleAuthSuccess({ token, user, message }) {
    const nextAuth = { token, user }
    saveStoredAuth(nextAuth)
    setLoading(true)
    setAuth(nextAuth)
    setAuthPrompt('')
    setError('')
    setNotice(message || `Welcome, ${user.name}!`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleLogout() {
    fetch(`${API_BASE}/auth/logout`, { method: 'POST' }).catch(() => {})
    saveStoredAuth(null)
    setAuth(null)
    setHazards([])
    setTotalHazards(0)
    setFormOpen(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
    resetLocationHelperState()
    setError('')
    setNotice('')
    setAuthMode('login')
    setAuthPrompt('You have been logged out.')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openCreateForm() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    resetLocationHelperState()
    setMapCenter(DEFAULT_MAP_CENTER)
    setMapZoom(9)
    setFormOpen(true)
    setNotice('')
    document.getElementById('report')?.scrollIntoView({ behavior: 'smooth' })
  }

  async function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationNote({
        type: 'warning',
        message: 'This browser cannot access device location. Type your place or pick it on the map.',
      })
      return
    }

    setLocating(true)
    setError('')
    setLocationNote(null)
    setSearchResults([])

    try {
      const { latitude, longitude, accuracy } = await getBestCurrentPosition({
        timeoutMs: 8000,
        desiredAccuracyMeters: 50,
      })
      const geo = await reverseGeocode(latitude, longitude)
      const placeName = geo?.placeName || ''

      if (accuracy !== null && accuracy > MAX_AUTO_SAVE_ACCURACY_METERS) {
        setForm((current) => ({
          ...current,
          latitude: '',
          longitude: '',
        }))
        setLocationAccuracy(null)
        setApproxCoords({ latitude, longitude, accuracy, placeName })
        setMapCenter({ latitude, longitude })
        setMapZoom(12)
        setMapFocusKey((k) => k + 1)
        setMapOpen(true)
        setLocationNote({
          type: 'warning',
          message: `Device returned only a coarse network/IP location (${formatAccuracy(accuracy)}${placeName ? ` near ${placeName}` : ''}), which is often far from your real spot on laptops/desktops. Search your street/town below or click your exact spot on the map.`,
        })
      } else {
        setForm((current) => ({
          ...current,
          latitude: String(latitude),
          longitude: String(longitude),
          location: placeName || `${latitude}, ${longitude}`,
        }))
        setApproxCoords(null)
        setLocationAccuracy(accuracy)
        setMapCenter({ latitude, longitude })
        setMapZoom(16)
        setMapFocusKey((k) => k + 1)
        setMapOpen(true)

        if (accuracy !== null && accuracy <= HIGH_ACCURACY_METERS) {
          setLocationNote({
            type: 'success',
            message: `Current location detected (${formatAccuracy(accuracy)}). Check the pin on the map and click to adjust if needed.`,
          })
        } else {
          setLocationNote({
            type: 'info',
            message: `Location detected${accuracy ? ` (${formatAccuracy(accuracy)})` : ''}. Please verify on the map and click to adjust if needed.`,
          })
        }
      }
    } catch (locationError) {
      const messages = {
        UNSUPPORTED: 'This browser cannot access device location. Type your place or pick it on the map.',
        PERMISSION_DENIED: 'Location permission was blocked. Allow location access in your browser, or search/pick on the map.',
        TIMEOUT: 'Timed out while waiting for an accurate location. Try searching your place or picking on the map.',
        UNAVAILABLE: 'Could not get your device location. Check your device location settings or pick on the map.',
      }
      setLocationNote({
        type: 'warning',
        message: messages[locationError.message] || messages.UNAVAILABLE,
      })
    } finally {
      setLocating(false)
    }
  }

  function acceptApproxLocation() {
    if (!approxCoords) return
    const { latitude, longitude, accuracy, placeName } = approxCoords
    setForm((current) => ({
      ...current,
      latitude: String(latitude),
      longitude: String(longitude),
      location: placeName || current.location || `${latitude}, ${longitude}`,
    }))
    setLocationAccuracy(accuracy)
    setApproxCoords(null)
    setLocationNote({
      type: 'info',
      message: `Using detected point (${formatAccuracy(accuracy)}). You can click anywhere on the map to refine it.`,
    })
  }

  async function handleMapPick(latitude, longitude) {
    setForm((current) => ({
      ...current,
      latitude: String(latitude),
      longitude: String(longitude),
    }))
    setApproxCoords(null)
    setLocationAccuracy(null)
    setSearchResults([])
    setLocationNote({
      type: 'info',
      message: 'Pin updated. Looking up place name…',
    })

    const geo = await reverseGeocode(latitude, longitude)
    setForm((current) => ({
      ...current,
      location: geo?.placeName || `${latitude}, ${longitude}`,
    }))
    setLocationNote({
      type: 'success',
      message: 'Exact map pin selected.',
    })
  }

  async function handlePlaceSearch() {
    const query = form.location.trim()
    if (query.length < 2) {
      setLocationNote({
        type: 'warning',
        message: 'Type a street, area, or town name first, then click "Find on map".',
      })
      return
    }
    setSearchingPlace(true)
    setLocationNote(null)
    const results = await searchPlaces(query)
    setSearchingPlace(false)
    setSearchResults(results)
    if (results.length === 0) {
      setLocationNote({
        type: 'warning',
        message: 'No matching place found. Try adding your city/district, or click directly on the map.',
      })
      setMapOpen(true)
    }
  }

  function selectSearchResult(result) {
    setForm((current) => ({
      ...current,
      location: result.label,
      latitude: String(result.latitude),
      longitude: String(result.longitude),
    }))
    setApproxCoords(null)
    setLocationAccuracy(null)
    setSearchResults([])
    setMapCenter({ latitude: result.latitude, longitude: result.longitude })
    setMapZoom(16)
    setMapFocusKey((k) => k + 1)
    setMapOpen(true)
    setLocationNote({
      type: 'success',
      message: 'Place found. Click the map if you want to fine-tune the exact spot.',
    })
  }

  function handleLocationInputChange(value) {
    const hadCoordinates = form.latitude !== '' || form.longitude !== ''
    setForm((current) => ({
      ...current,
      location: value,
      latitude: '',
      longitude: '',
    }))
    setSearchResults([])
    if (hadCoordinates) {
      setLocationAccuracy(null)
      setApproxCoords(null)
      setLocationNote({
        type: 'info',
        message: 'Old map pin cleared because you edited the location text. Click "Find on map" or "Use my current location" if you want a new pin.',
      })
    }
  }

  function clearSavedCoordinates() {
    setForm((current) => ({
      ...current,
      latitude: '',
      longitude: '',
    }))
    setLocationAccuracy(null)
    setApproxCoords(null)
    setLocationNote(null)
  }

  function toggleMapPicker() {
    setMapOpen((open) => {
      const next = !open
      if (next) {
        if (form.latitude !== '' && form.longitude !== '') {
          setMapCenter({
            latitude: Number(form.latitude),
            longitude: Number(form.longitude),
          })
          setMapZoom(16)
        } else if (approxCoords) {
          setMapCenter({
            latitude: approxCoords.latitude,
            longitude: approxCoords.longitude,
          })
          setMapZoom(12)
        } else {
          setMapCenter(DEFAULT_MAP_CENTER)
          setMapZoom(9)
        }
        setMapFocusKey((k) => k + 1)
      }
      return next
    })
  }

  function openEditForm(hazard) {
    setEditingId(hazard._id)
    const hasCoords = hazard.latitude != null && hazard.longitude != null
    setForm({
      title: hazard.title || '',
      category: hazard.category || 'Road Damage',
      severity: hazard.severity || 'Medium',
      location: hazard.location || '',
      latitude: hazard.latitude ?? '',
      longitude: hazard.longitude ?? '',
      description: hazard.description || '',
      image: null,
    })
    resetLocationHelperState()
    if (hasCoords) {
      setMapCenter({ latitude: hazard.latitude, longitude: hazard.longitude })
      setMapZoom(16)
      setMapFocusKey((k) => k + 1)
    } else {
      setMapCenter(DEFAULT_MAP_CENTER)
      setMapZoom(9)
    }
    setFormOpen(true)
    setNotice('')
    document.getElementById('report')?.scrollIntoView({ behavior: 'smooth' })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!auth?.token) {
      handleSessionExpired()
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      let response
      if (editingId) {
        response = await fetch(`${API_URL}/${editingId}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${auth.token}`,
          },
          body: JSON.stringify({
            title: form.title,
            category: form.category,
            severity: form.severity,
            location: form.location,
            latitude: form.latitude === '' ? null : Number(form.latitude),
            longitude: form.longitude === '' ? null : Number(form.longitude),
            description: form.description,
          }),
        })
      } else {
        const body = new FormData()
        Object.entries(form).forEach(([key, value]) => {
          if (value !== null) body.append(key, value)
        })
        response = await fetch(API_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${auth.token}`,
          },
          body,
        })
      }
      if (response.status === 401) {
        handleSessionExpired()
        return
      }
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || data.message || 'Could not save the report.')
      setFormOpen(false)
      setForm(EMPTY_FORM)
      resetLocationHelperState()
      setEditingId(null)
      setNotice(editingId ? 'Report updated.' : 'Hazard reported. Thank you for helping your community.')
      await loadHazards(1)
      document.getElementById('hazards')?.scrollIntoView({ behavior: 'smooth' })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  async function updateHazard(id, action) {
    if (!auth?.token) {
      handleSessionExpired()
      return
    }
    setError('')
    setNotice('')
    try {
      const isConfirm = action === 'confirm'
      const response = await fetch(`${API_URL}/${id}/${isConfirm ? 'confirm' : 'status'}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.token}`,
        },
        ...(!isConfirm && { body: JSON.stringify({ status: 'Resolved' }) }),
      })
      if (response.status === 401) {
        handleSessionExpired()
        return
      }
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || data.message || 'Could not update the report.')
      setNotice(isConfirm ? 'Thanks for confirming this report.' : 'Hazard marked as resolved.')
      await loadHazards(page)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  async function deleteHazard(hazard) {
    if (!auth?.token) {
      handleSessionExpired()
      return
    }
    if (!window.confirm(`Delete “${hazard.title}”? This cannot be undone.`)) return
    setError('')
    setNotice('')
    try {
      const response = await fetch(`${API_URL}/${hazard._id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${auth.token}`,
        },
      })
      if (response.status === 401) {
        handleSessionExpired()
        return
      }
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || data.message || 'Could not delete the report.')
      const nextPage = hazards.length === 1 && page > 1 ? page - 1 : page
      setNotice('Report deleted.')
      await loadHazards(nextPage)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100'
  const savedPin =
    form.latitude !== '' && form.longitude !== ''
      ? { latitude: Number(form.latitude), longitude: Number(form.longitude) }
      : null

  if (!auth?.token) {
    return (
      <div className="min-h-screen bg-[#f5f8f7] text-slate-800">
        <header className="border-b border-slate-100 bg-white/95 backdrop-blur">
          <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <div className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-teal-800">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-700 text-lg text-white">S</span> SafeRoute
            </div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <button
                type="button"
                onClick={() => {
                  setAuthPrompt('')
                  setAuthMode('login')
                }}
                className="rounded-xl px-3.5 py-2 text-slate-700 transition hover:bg-slate-100"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthPrompt('')
                  setAuthMode('register')
                }}
                className="rounded-xl bg-teal-700 px-4 py-2 text-white shadow-sm transition hover:bg-teal-800"
              >
                Sign up
              </button>
            </div>
          </nav>
        </header>

        <main>
          <AuthPage
            key={authMode}
            initialMode={authMode}
            promptMessage={authPrompt}
            onSuccess={handleAuthSuccess}
          />
        </main>

        <footer className="border-t border-slate-200 bg-white px-5 py-7 text-center text-sm text-slate-500">
          SafeRoute · Making public spaces safer, together.
        </footer>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f5f8f7] text-slate-800">
      <header className="sticky top-0 z-10 border-b border-slate-100 bg-white/95 backdrop-blur">
        <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <a
            href="#home"
            className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-teal-800"
            aria-label="SafeRoute home"
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-700 text-lg text-white">S</span> SafeRoute
          </a>
          <div className="flex flex-wrap items-center gap-3 text-sm font-semibold sm:gap-5">
            <a className="hidden text-slate-600 hover:text-teal-700 sm:inline" href="#home">Home</a>
            <a className="hidden text-slate-600 hover:text-teal-700 sm:inline" href="#hazards">View hazards</a>
            <button
              onClick={openCreateForm}
              className="rounded-xl bg-teal-700 px-4 py-2.5 text-white shadow-sm transition hover:bg-teal-800"
            >
              Report a hazard
            </button>
            <span className="hidden rounded-full bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 md:inline">
              {auth.user.name}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-slate-700 transition hover:bg-slate-100"
            >
              Logout
            </button>
          </div>
        </nav>
      </header>

      <main>
        <section id="home" className="overflow-hidden bg-gradient-to-br from-teal-950 via-teal-900 to-emerald-800 px-5 py-20 text-white sm:py-28">
          <div className="mx-auto max-w-6xl">
            <p className="mb-5 inline-flex rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-teal-100">Community powered safety</p>
            <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">Making public spaces safer for everyone.</h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-teal-50/85">Report public hazards, discover unsafe areas, and help your community respond. Every useful report helps someone make a safer choice.</p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button onClick={openCreateForm} className="rounded-xl bg-white px-6 py-3.5 font-bold text-teal-900 shadow-lg transition hover:bg-teal-50">Report a hazard <span aria-hidden="true">→</span></button>
              <a href="#hazards" className="rounded-xl border border-white/30 px-6 py-3.5 font-bold text-white transition hover:bg-white/10">Explore reports</a>
            </div>
            <div className="mt-12 flex items-center gap-3 text-sm text-teal-100"><span className="h-2.5 w-2.5 rounded-full bg-emerald-300" /> {totalHazards} community {totalHazards === 1 ? 'report' : 'reports'} shared</div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-5 px-5 py-14 sm:grid-cols-3 sm:px-8">
          {[
            ['01', 'Report a hazard', 'Share a clear description and photo so neighbors know what to look out for.'],
            ['02', 'Stay informed', 'Browse recent reports and learn where extra care may be needed.'],
            ['03', 'Confirm or resolve', 'Confirm an existing report or mark it resolved when the hazard is fixed.'],
          ].map(([number, title, description]) => (
            <article key={number} className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
              <span className="text-sm font-bold text-teal-700">{number} / SAFER TOGETHER</span>
              <h2 className="mt-4 text-xl font-bold text-slate-900">{title}</h2>
              <p className="mt-2 leading-7 text-slate-600">{description}</p>
            </article>
          ))}
        </section>

        <section id="report" className="mx-auto max-w-6xl scroll-mt-24 px-5 pb-10 sm:px-8">
          {formOpen && <div className="rounded-3xl border border-teal-100 bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div><p className="text-sm font-bold uppercase tracking-wider text-teal-700">Community report</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900">{editingId ? 'Update this report' : 'Report a hazard'}</h2><p className="mt-2 text-slate-600">Add enough detail to help people understand the issue and where it is.</p></div>
              <button onClick={() => setFormOpen(false)} className="rounded-lg px-3 py-2 text-slate-500 hover:bg-slate-100" aria-label="Close form">✕</button>
            </div>
            <form onSubmit={handleSubmit} className="grid gap-5 sm:grid-cols-2">
              <label className="text-sm font-semibold">Title<input className={inputClass} required minLength="3" maxLength="100" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Broken footpath near the library" /></label>
              <div className="text-sm font-semibold">
                <label htmlFor="hazard-location">Location</label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="hazard-location"
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                    required
                    value={form.location}
                    onChange={(e) => handleLocationInputChange(e.target.value)}
                    placeholder="Street, area or nearby landmark"
                  />
                  <button
                    type="button"
                    onClick={handlePlaceSearch}
                    disabled={searchingPlace}
                    className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  >
                    {searchingPlace ? 'Searching…' : 'Find on map'}
                  </button>
                </div>
                <span className="mt-1.5 block font-normal text-slate-500">Type a place name to search, use your device location, or click the map.</span>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={useCurrentLocation}
                    disabled={locating}
                    className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
                  >
                    {locating ? 'Getting accurate location…' : '◎ Use my current location'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleMapPicker}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {mapOpen ? 'Hide map' : 'Pick / verify on map'}
                  </button>
                  {savedPin && (
                    <button
                      type="button"
                      onClick={clearSavedCoordinates}
                      className="rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      Clear pin
                    </button>
                  )}
                </div>

                {searchResults.length > 0 && (
                  <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
                    {searchResults.map((result) => (
                      <li key={result.id}>
                        <button
                          type="button"
                          onClick={() => selectSearchResult(result)}
                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900"
                        >
                          <span className="block font-bold text-slate-900">{result.label}</span>
                          {result.detail && result.detail !== result.label && (
                            <span className="block truncate text-[11px] text-slate-500">{result.detail}</span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {savedPin && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs font-medium text-emerald-700">
                    <span>
                      Pin saved: {savedPin.latitude}, {savedPin.longitude}
                      {locationAccuracy ? ` (${formatAccuracy(locationAccuracy)})` : ''}
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${savedPin.latitude},${savedPin.longitude}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-teal-700 hover:underline"
                    >
                      Preview in Google Maps ↗
                    </a>
                  </div>
                )}

                {locationNote && (
                  <div
                    className={`mt-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                      locationNote.type === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : locationNote.type === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <p>{locationNote.message}</p>
                    {approxCoords && (
                      <button
                        type="button"
                        onClick={acceptApproxLocation}
                        className="mt-2 font-bold text-amber-900 underline hover:text-amber-950"
                      >
                        Use detected spot anyway ({approxCoords.latitude}, {approxCoords.longitude})
                      </button>
                    )}
                  </div>
                )}

                {mapOpen && (
                  <LocationMapPicker
                    key={mapFocusKey}
                    initialCenter={mapCenter}
                    initialZoom={mapZoom}
                    pin={savedPin}
                    approximatePin={approxCoords}
                    onPickLocation={handleMapPick}
                  />
                )}
              </div>
              <label className="text-sm font-semibold">Category<select className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option>Road Damage</option><option>Waterlogging</option><option>Poor Street Lighting</option><option>Fallen Trees</option><option>Open Manholes</option></select></label>
              <label className="text-sm font-semibold">Severity<select className={inputClass} value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}><option>Low</option><option>Medium</option><option>High</option></select></label>
              <label className="text-sm font-semibold sm:col-span-2">Description<textarea className={inputClass} required minLength="5" rows="4" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What is unsafe? Add useful details for people nearby." /></label>
              {!editingId && <label className="text-sm font-semibold sm:col-span-2">Photo <span className="font-normal text-slate-500">(optional, image up to 2 MB)</span><input className={`${inputClass} file:mr-4 file:rounded-lg file:border-0 file:bg-teal-50 file:px-4 file:py-2 file:font-semibold file:text-teal-800`} type="file" accept="image/*" onChange={(e) => setForm({ ...form, image: e.target.files?.[0] || null })} /></label>}
              <div className="flex flex-wrap gap-3 sm:col-span-2"><button disabled={saving} className="rounded-xl bg-teal-700 px-6 py-3 font-bold text-white transition hover:bg-teal-800 disabled:opacity-60">{saving ? 'Saving…' : editingId ? 'Save changes' : 'Submit report'}</button><button type="button" onClick={() => setFormOpen(false)} className="rounded-xl border border-slate-200 px-6 py-3 font-bold text-slate-700 hover:bg-slate-50">Cancel</button></div>
            </form>
          </div>}
        </section>

        <section id="hazards" className="mx-auto max-w-6xl scroll-mt-24 px-5 pb-20 sm:px-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div><p className="text-sm font-bold uppercase tracking-wider text-teal-700">Know before you go</p><h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">Recent hazard reports</h2><p className="mt-2 text-slate-600">Updates shared by people in your community.</p></div>
            <div className="rounded-2xl border border-slate-100 bg-white px-5 py-3 shadow-sm"><span className="text-2xl font-extrabold text-teal-800">{totalHazards}</span><span className="ml-2 text-sm font-medium text-slate-600">total reports</span></div>
          </div>
          {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">{notice}</p>}
          {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">{error}</p>}
          {loading ? <div className="rounded-2xl bg-white p-10 text-center text-slate-600">Loading community reports…</div> : hazards.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><h3 className="text-xl font-bold text-slate-900">No reports on this page yet</h3><p className="mt-2 text-slate-600">Be the first to share a hazard with your community.</p><button onClick={openCreateForm} className="mt-5 rounded-xl bg-teal-700 px-5 py-3 font-bold text-white hover:bg-teal-800">Report a hazard</button></div> : <div className="grid gap-6 md:grid-cols-2">
            {hazards.map((hazard) => {
              const imagePath = hazard.image?.replaceAll('\\', '/')
              const imageUrl = imagePath ? `http://localhost:5000/${imagePath.replace(/^\/+/, '')}` : null
              const hasCoordinates = hazard.latitude != null && hazard.longitude != null
              const mapQuery = hasCoordinates ? `${hazard.latitude},${hazard.longitude}` : hazard.location
              const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mapQuery)
              const resolved = hazard.status === 'Resolved'
              const isOwner = Boolean(auth?.user && hazard.createdBy && hazard.createdBy === auth.user.id)
              const alreadyConfirmed = Boolean(
                auth?.user && Array.isArray(hazard.confirmedBy) && hazard.confirmedBy.includes(auth.user.id),
              )
              return <article key={hazard._id} className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm transition hover:shadow-md">
                {imageUrl && <img src={imageUrl} alt={`Reported hazard: ${hazard.title}`} className="h-52 w-full bg-slate-100 object-cover" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
                <div className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-xs font-bold uppercase tracking-wider text-teal-700">{hazard.category || 'Hazard'}</span><h3 className="mt-1 text-xl font-extrabold text-slate-900">{hazard.title || 'Untitled report'}</h3></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${resolved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{hazard.status || 'Pending'}</span></div>
                  <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium"><p className="flex items-start gap-2 text-slate-700"><span aria-hidden="true">⌖</span>{hazard.location || 'Location not provided'}</p>{(hazard.location || hasCoordinates) && <a href={mapUrl} target="_blank" rel="noreferrer" className="font-bold text-teal-700 hover:text-teal-900 hover:underline">Open in Google Maps ↗</a>}</div>
                  <p className="mt-3 leading-6 text-slate-600">{hazard.description || 'No description provided.'}</p>
                  <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className={`rounded-lg px-2.5 py-1.5 ${hazard.severity === 'High' ? 'bg-red-50 text-red-700' : hazard.severity === 'Low' ? 'bg-blue-50 text-blue-700' : 'bg-orange-50 text-orange-700'}`}>{hazard.severity || 'Severity unknown'} severity</span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-600">{hazard.confirmations || 0} confirmations</span>
                    {hazard.createdByName && <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-600">By {hazard.createdByName}</span>}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    {!resolved && (
                      <button
                        onClick={() => updateHazard(hazard._id, 'confirm')}
                        disabled={alreadyConfirmed}
                        className="rounded-lg bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800 hover:bg-teal-100 disabled:cursor-default disabled:opacity-60"
                      >
                        {alreadyConfirmed ? '✓ Confirmed' : 'Confirm report'}
                      </button>
                    )}
                    {!resolved && (
                      <button
                        onClick={() => updateHazard(hazard._id, 'resolve')}
                        className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        Mark resolved
                      </button>
                    )}
                    {isOwner && (
                      <button
                        onClick={() => openEditForm(hazard)}
                        className="rounded-lg px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100"
                      >
                        Edit
                      </button>
                    )}
                    {isOwner && (
                      <button
                        onClick={() => deleteHazard(hazard)}
                        className="rounded-lg px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            })}
          </div>}
          {!loading && totalPages > 1 && <div className="mt-8 flex items-center justify-center gap-4"><button disabled={page <= 1} onClick={() => loadHazards(page - 1)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40">← Previous</button><span className="text-sm font-semibold text-slate-600">Page {page} of {totalPages}</span><button disabled={page >= totalPages} onClick={() => loadHazards(page + 1)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40">Next →</button></div>}
        </section>
      </main>
      <footer className="border-t border-slate-200 bg-white px-5 py-7 text-center text-sm text-slate-500">SafeRoute · Making public spaces safer, together.</footer>
    </div>
  )
}

export default App
