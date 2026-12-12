export const HIGH_ACCURACY_METERS = 150
export const MAX_AUTO_SAVE_ACCURACY_METERS = 1000

/**
 * Watch device geolocation briefly so a coarse initial IP/cached reading can be
 * replaced by a more accurate Wi-Fi or GPS fix before resolving.
 */
export function getBestCurrentPosition({
  timeoutMs = 8000,
  desiredAccuracyMeters = 50,
} = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('UNSUPPORTED'))
      return
    }

    let bestReading = null
    let settled = false
    let watchId = null
    let settleTimer = null

    const finish = (callback) => {
      if (settled) return
      settled = true
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      if (settleTimer !== null) clearTimeout(settleTimer)
      callback()
    }

    const toCoordinates = (position) => ({
      latitude: Number(position.coords.latitude.toFixed(6)),
      longitude: Number(position.coords.longitude.toFixed(6)),
      accuracy: Number.isFinite(position.coords.accuracy)
        ? Math.round(position.coords.accuracy)
        : null,
    })

    settleTimer = setTimeout(() => {
      if (bestReading) {
        finish(() => resolve(bestReading))
      } else {
        finish(() => reject(new Error('TIMEOUT')))
      }
    }, timeoutMs)

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const reading = toCoordinates(position)
        const bestAccuracy = bestReading?.accuracy ?? Infinity
        const currentAccuracy = reading.accuracy ?? Infinity

        if (!bestReading || currentAccuracy < bestAccuracy) {
          bestReading = reading
        }

        if (reading.accuracy !== null && reading.accuracy <= desiredAccuracyMeters) {
          finish(() => resolve(bestReading))
        }
      },
      (geoError) => {
        if (geoError.code === 1) {
          finish(() => reject(new Error('PERMISSION_DENIED')))
          return
        }
        if (bestReading) {
          finish(() => resolve(bestReading))
          return
        }
        if (geoError.code === 3) {
          finish(() => reject(new Error('TIMEOUT')))
        } else {
          finish(() => reject(new Error('UNAVAILABLE')))
        }
      },
      {
        enableHighAccuracy: true,
        timeout: Math.max(timeoutMs, 10000),
        maximumAge: 0,
      },
    )
  })
}

export function formatAccuracy(meters) {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) {
    return ''
  }
  if (meters >= 1000) {
    return `~${(meters / 1000).toFixed(1)} km`
  }
  return `~${Math.round(meters)} m`
}

function formatNominatimAddress(data) {
  const addr = data?.address
  if (!addr) return data?.display_name || ''

  const street = [addr.road, addr.neighbourhood || addr.suburb || addr.hamlet]
    .filter(Boolean)
    .join(', ')
  const locality = addr.village || addr.town || addr.city || addr.county || ''
  const region = addr.state || ''

  const parts = []
  if (street) parts.push(street)
  if (locality && !street.includes(locality)) parts.push(locality)
  if (region && !parts.includes(region)) parts.push(region)

  return parts.join(', ') || data.display_name || ''
}

export async function reverseGeocode(latitude, longitude) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1&accept-language=en`
    const response = await fetch(url)
    if (response.ok) {
      const data = await response.json()
      const placeName = formatNominatimAddress(data)
      if (placeName) {
        return { placeName, displayName: data.display_name || placeName }
      }
    }
  } catch {
    // Fall through to secondary reverse geocoder
  }

  try {
    const fallbackUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&localityLanguage=en`
    const response = await fetch(fallbackUrl)
    if (response.ok) {
      const data = await response.json()
      const parts = [
        data.locality,
        data.city && data.city !== data.locality ? data.city : '',
        data.principalSubdivision,
      ].filter(Boolean)
      const placeName = parts.join(', ')
      if (placeName) {
        return { placeName, displayName: placeName }
      }
    }
  } catch {
    // Ignore network failures and return null
  }

  return null
}

export async function searchPlaces(query) {
  const trimmed = query.trim()
  if (trimmed.length < 2) return []

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(trimmed)}&limit=5&addressdetails=1&accept-language=en`
    const response = await fetch(url)
    if (response.ok) {
      const results = await response.json()
      if (Array.isArray(results) && results.length > 0) {
        return results.map((item) => ({
          id: String(item.place_id),
          label: formatNominatimAddress(item) || item.display_name,
          detail: item.display_name,
          latitude: Number(Number(item.lat).toFixed(6)),
          longitude: Number(Number(item.lon).toFixed(6)),
        }))
      }
    }
  } catch {
    // Fall through to Photon search
  }

  try {
    const fallbackUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=5&lang=en`
    const response = await fetch(fallbackUrl)
    if (response.ok) {
      const data = await response.json()
      const features = Array.isArray(data?.features) ? data.features : []
      return features.map((feature, index) => {
        const props = feature.properties || {}
        const [lon, lat] = feature.geometry?.coordinates || []
        const label = [props.name, props.street, props.city, props.state, props.country]
          .filter(Boolean)
          .join(', ')
        return {
          id: `${props.osm_id || index}`,
          label: label || `${lat}, ${lon}`,
          detail: label,
          latitude: Number(Number(lat).toFixed(6)),
          longitude: Number(Number(lon).toFixed(6)),
        }
      })
    }
  } catch {
    // Ignore network errors
  }

  return []
}
