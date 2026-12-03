import type {
  WeatherAccessoryMode,
  WeatherCondition,
  WeatherSnapshot,
  WeatherState,
} from '../types/fish'

export interface QuickCityOption {
  name: string
  lat: number
  lon: number
}

export const QUICK_CITIES: QuickCityOption[] = [
  { name: '台北', lat: 25.033, lon: 121.5654 },
  { name: '新北', lat: 25.012, lon: 121.4657 },
  { name: '基隆', lat: 25.1276, lon: 121.7392 },
  { name: '桃園', lat: 24.9936, lon: 121.301 },
  { name: '新竹', lat: 24.8138, lon: 120.9675 },
  { name: '台中', lat: 24.1477, lon: 120.6736 },
  { name: '台南', lat: 22.9997, lon: 120.227 },
  { name: '高雄', lat: 22.6273, lon: 120.3014 },
  { name: '花蓮', lat: 23.9872, lon: 121.6015 },
]

export function createInitialWeatherState(): WeatherState {
  return {
    current: null,
    accessoryMode: 'auto',
    manualCity: '',
  }
}

export function interpretWmoWeather(
  code: number,
  isDay: boolean,
  tempC = 24
): { condition: WeatherCondition; label: string; emoji: string } {
  if (code === 95 || code === 96 || code === 99) {
    return { condition: 'storm', label: '雷陣雨', emoji: '⛈️' }
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    const heavy = code >= 63 || code >= 81
    return {
      condition: 'rainy',
      label: heavy ? '大雨' : code <= 55 ? '毛毛雨' : '下雨',
      emoji: heavy ? '🌧️' : '🌦️',
    }
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'snowy', label: '下雪', emoji: '❄️' }
  }
  if (code === 0 || code === 1) {
    if (!isDay) {
      return { condition: 'clear_night', label: '晴朗夜晚', emoji: '🌙' }
    }
    return {
      condition: 'sunny',
      label: tempC >= 29 ? '艷陽高照' : '大晴天',
      emoji: '☀️',
    }
  }
  if (code === 2) {
    return {
      condition: isDay ? 'sunny' : 'cloudy',
      label: '多雲時晴',
      emoji: isDay ? '⛅' : '☁️',
    }
  }
  if (code === 45 || code === 48) {
    return { condition: 'cloudy', label: '有霧', emoji: '🌫️' }
  }
  return { condition: 'cloudy', label: '陰天', emoji: '☁️' }
}

export type ActiveWeatherAccessory = 'umbrella' | 'sunglasses' | 'none'

export function resolveActiveAccessory(weather?: WeatherState | null): ActiveWeatherAccessory {
  if (!weather) return 'none'
  if (weather.accessoryMode === 'umbrella') return 'umbrella'
  if (weather.accessoryMode === 'sunglasses') return 'sunglasses'
  if (weather.accessoryMode === 'none') return 'none'

  const cur = weather.current
  if (!cur) return 'none'
  if (cur.condition === 'rainy' || cur.condition === 'storm' || cur.precipProbPct >= 65) {
    return 'umbrella'
  }
  if (cur.condition === 'sunny' && cur.isDay) {
    return 'sunglasses'
  }
  return 'none'
}

export function getAccessoryLabel(acc: ActiveWeatherAccessory): string {
  if (acc === 'umbrella') return '☂️ 透明小雨傘'
  if (acc === 'sunglasses') return '🕶️ 酷炫墨鏡'
  return '🫧 無配件'
}

async function fetchJsonTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const resp = await fetch(url, { signal: controller.signal })
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
    return (await resp.json()) as T
  } finally {
    window.clearTimeout(timer)
  }
}

function getBrowserCoords(timeoutMs = 5500): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude })
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600_000 }
    )
  })
}

async function reverseGeocodeCity(lat: number, lon: number): Promise<string> {
  try {
    const data = await fetchJsonTimeout<{
      city?: string
      locality?: string
      principalSubdivision?: string
    }>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&localityLanguage=zh-Hant`,
      4500
    )
    return (
      data.city?.trim() ||
      data.principalSubdivision?.trim() ||
      data.locality?.trim() ||
      '目前位置'
    )
  } catch {
    return '目前位置'
  }
}

async function resolveIpLocation(): Promise<{ city: string; lat: number; lon: number } | null> {
  try {
    const geo = await fetchJsonTimeout<{
      city?: string
      region?: string
      latitude?: string | number
      longitude?: string | number
    }>('https://get.geojs.io/v1/ip/geo.json', 5000)
    const lat = Number(geo.latitude)
    const lon = Number(geo.longitude)
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return {
        city: geo.city || geo.region || '所在地',
        lat,
        lon,
      }
    }
  } catch {
    // try backup IP lookup
  }

  try {
    const who = await fetchJsonTimeout<{
      success?: boolean
      city?: string
      region?: string
      latitude?: number
      longitude?: number
    }>('https://ipwho.is/', 5000)
    if (who.success && typeof who.latitude === 'number' && typeof who.longitude === 'number') {
      return {
        city: who.city || who.region || '所在地',
        lat: who.latitude,
        lon: who.longitude,
      }
    }
  } catch {
    // ignore
  }
  return null
}

async function geocodeManualCity(
  cityQuery: string
): Promise<{ city: string; lat: number; lon: number }> {
  const clean = cityQuery.trim()
  const quick = QUICK_CITIES.find((c) => clean.includes(c.name) || c.name.includes(clean))
  if (quick) return { city: quick.name, lat: quick.lat, lon: quick.lon }

  const data = await fetchJsonTimeout<{
    results?: Array<{ name?: string; latitude?: number; longitude?: number }>
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=zh&format=json`,
    6500
  )
  const hit = data.results?.[0]
  if (hit && typeof hit.latitude === 'number' && typeof hit.longitude === 'number') {
    return {
      city: hit.name || clean,
      lat: hit.latitude,
      lon: hit.longitude,
    }
  }
  throw new Error(`找不到城市「${clean}」，請改試台北、台中、高雄或英文城市名。`)
}

interface OpenMeteoResponse {
  current?: {
    temperature_2m?: number
    apparent_temperature?: number
    weather_code?: number
    is_day?: number
    wind_speed_10m?: number
  }
  daily?: {
    precipitation_probability_max?: number[]
  }
}

export async function fetchPhoneWeather(opts?: {
  manualCity?: string
  preferGps?: boolean
}): Promise<WeatherSnapshot> {
  const manual = opts?.manualCity?.trim() || ''
  let city = '台北'
  let lat = 25.033
  let lon = 121.5654
  let source: WeatherSnapshot['source'] = 'manual'

  if (manual) {
    const resolved = await geocodeManualCity(manual)
    city = resolved.city
    lat = resolved.lat
    lon = resolved.lon
    source = 'manual'
  } else {
    const gps = opts?.preferGps !== false ? await getBrowserCoords() : null
    if (gps) {
      lat = gps.lat
      lon = gps.lon
      city = await reverseGeocodeCity(lat, lon)
      source = 'gps'
    } else {
      const ipLoc = await resolveIpLocation()
      if (ipLoc) {
        city = ipLoc.city
        lat = ipLoc.lat
        lon = ipLoc.lon
        source = 'ip'
      }
    }
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m' +
    '&daily=precipitation_probability_max&forecast_days=1&timezone=auto'

  const data = await fetchJsonTimeout<OpenMeteoResponse>(url, 9000)
  const cur = data.current
  if (!cur || typeof cur.temperature_2m !== 'number') {
    throw new Error('天氣資料暫時無法讀取，請稍後重試')
  }

  const tempC = Math.round(cur.temperature_2m)
  const apparentC = Math.round(cur.apparent_temperature ?? cur.temperature_2m)
  const weatherCode = cur.weather_code ?? 0
  const isDay = (cur.is_day ?? 1) === 1
  const precipProbPct = Math.round(data.daily?.precipitation_probability_max?.[0] ?? 0)
  const windKmh = Math.round(cur.wind_speed_10m ?? 0)
  const info = interpretWmoWeather(weatherCode, isDay, tempC)

  return {
    city,
    latitude: lat,
    longitude: lon,
    temperatureC: tempC,
    apparentC,
    weatherCode,
    condition: info.condition,
    conditionLabel: info.label,
    emoji: info.emoji,
    isDay,
    precipProbPct,
    windKmh,
    updatedAt: Date.now(),
    source,
  }
}

export function getWeatherFishReminder(weather?: WeatherState | null): string {
  const cur = weather?.current
  const acc = resolveActiveAccessory(weather)
  if (!cur) return ''

  if (cur.condition === 'storm') {
    return `⛈️ ${cur.city}正在打雷下雨（${cur.temperatureC}°C）！本鯨都撐好透明小雨傘了，出門千萬別淋濕喔！`
  }
  if (cur.condition === 'rainy') {
    return `☔ 偵測到${cur.city}在下${cur.conditionLabel}（${cur.temperatureC}°C）！本鯨已經在水族箱撐起透明小雨傘了，出門記得帶傘！`
  }
  if (cur.precipProbPct >= 65) {
    return `🌂 ${cur.city}今天降雨機率高達 ${cur.precipProbPct}%！本鯨先把透明小雨傘準備好了，你包包也塞一把傘吧～`
  }
  if (acc === 'sunglasses') {
    return `🕶️ ${cur.city}現在大太陽（${cur.temperatureC}°C）！本鯨戴上墨鏡是不是超帥？出門記得防曬多喝水喔！`
  }
  if (cur.temperatureC <= 15) {
    return `🧣 ${cur.city}現在只有 ${cur.temperatureC}°C 有點冷耶，出門記得加件外套別著涼了！`
  }
  return `${cur.emoji} ${cur.city}現在 ${cur.temperatureC}°C（${cur.conditionLabel}），很適合跟本鯨一起吃白飯摸魚～`
}

export function summarizeWeatherForPrompt(weather?: WeatherState | null): string {
  if (!weather?.current) return ''
  const cur = weather.current
  const acc = resolveActiveAccessory(weather)
  const outfitDesc =
    acc === 'umbrella'
      ? '你已經在水族箱裡幫自己撐起了可愛的透明小雨傘 ☂️'
      : acc === 'sunglasses'
        ? '你已經幫自己戴上了超帥的酷炫墨鏡 🕶️'
        : '你目前輕鬆自在沒戴特別配件'

  return `使用者所在地「${cur.city}」即時天氣：${cur.emoji} ${cur.conditionLabel}，氣溫 ${cur.temperatureC}°C（體感 ${cur.apparentC}°C，降雨機率 ${cur.precipProbPct}%）。${outfitDesc}。（若正在下雨或降雨機率高，請自然提醒對方出門帶傘；大太陽可炫耀你的墨鏡提醒防曬！）`
}

export function getShortWeatherSummary(weather?: WeatherState | null): string {
  if (!weather?.current) return ''
  const cur = weather.current
  const acc = resolveActiveAccessory(weather)
  const accIcon = acc === 'umbrella' ? ' ☂️撐傘中' : acc === 'sunglasses' ? ' 🕶️墨鏡中' : ''
  return `${cur.city} ${cur.temperatureC}°C ${cur.conditionLabel}${accIcon}`
}

export function nextAccessoryModeLabel(mode: WeatherAccessoryMode): string {
  if (mode === 'auto') return '自動跟天氣'
  if (mode === 'umbrella') return '☂️ 透明小雨傘'
  if (mode === 'sunglasses') return '🕶️ 酷炫墨鏡'
  return '關閉配件'
}
