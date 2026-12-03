import { CloudRain, LocateFixed, RefreshCw, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import {
  getAccessoryLabel,
  getWeatherFishReminder,
  QUICK_CITIES,
  resolveActiveAccessory,
} from '../services/weatherService'
import type { WeatherAccessoryMode, WeatherState } from '../types/fish'
import { formatRelativeTime } from '../utils/tokens'

interface WeatherModalProps {
  open: boolean
  fishName: string
  weather: WeatherState
  isRefreshing: boolean
  onRefreshAuto: () => void
  onSelectCity: (city: string) => void
  onChangeAccessoryMode: (mode: WeatherAccessoryMode) => void
  onClose: () => void
}

const ACCESSORY_OPTIONS: Array<{ id: WeatherAccessoryMode; label: string }> = [
  { id: 'auto', label: '✨ 自動跟天氣' },
  { id: 'umbrella', label: '☂️ 透明小雨傘' },
  { id: 'sunglasses', label: '🕶️ 酷炫墨鏡' },
  { id: 'none', label: '🫧 先不戴' },
]

export function WeatherModal({
  open,
  fishName,
  weather,
  isRefreshing,
  onRefreshAuto,
  onSelectCity,
  onChangeAccessoryMode,
  onClose,
}: WeatherModalProps) {
  const [cityInput, setCityInput] = useState(weather.manualCity)

  if (!open) return null

  const cur = weather.current
  const activeAcc = resolveActiveAccessory(weather)
  const reminder = getWeatherFishReminder(weather)

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🌦️ 天氣感應與雨傘／墨鏡換裝</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="關閉天氣面板">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Current Weather Hero */}
          <div className="weather-hero-card">
            {cur ? (
              <>
                <div className="weather-hero-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 34, lineHeight: 1 }}>{cur.emoji}</span>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 800 }}>
                        {cur.city} · {cur.temperatureC}°C
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {cur.conditionLabel} · 體感 {cur.apparentC}°C · 降雨機率 {cur.precipProbPct}%
                      </div>
                    </div>
                  </div>
                  <span className="weather-acc-badge">{getAccessoryLabel(activeAcc)}</span>
                </div>

                {reminder && <div className="weather-fish-tip">🐋 {fishName}：{reminder}</div>}

                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--ink-muted)',
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>
                    定位來源：
                    {cur.source === 'gps'
                      ? '手機 GPS'
                      : cur.source === 'ip'
                        ? '網路位置'
                        : '手動城市'}
                  </span>
                  <span>更新於 {formatRelativeTime(cur.updatedAt)}</span>
                </div>
              </>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                <CloudRain size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                尚未取得天氣，點下方「自動感應目前天氣」或選你的城市吧！
              </div>
            )}
          </div>

          {/* Accessory Outfit Mode */}
          <div className="field-group">
            <span className="field-label">
              <Sparkles size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              水族箱穿搭模式（下雨自動撐透明傘、大太陽自動戴墨鏡，也可隨時試戴！）
            </span>
            <div className="chip-row">
              {ACCESSORY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn sm ${weather.accessoryMode === opt.id ? 'primary' : ''}`}
                  onClick={() => onChangeAccessoryMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Auto GPS/IP Refresh */}
          <button
            type="button"
            className="btn primary sm"
            disabled={isRefreshing}
            onClick={onRefreshAuto}
          >
            {isRefreshing ? <RefreshCw size={14} /> : <LocateFixed size={14} />}{' '}
            {isRefreshing ? '感應天氣中…' : '自動感應手機所在地即時天氣'}
          </button>

          {/* Quick Taiwan Cities + Custom Search */}
          <div className="field-group">
            <span className="field-label">快速切換城市</span>
            <div className="chip-row">
              {QUICK_CITIES.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  className={`btn sm ${cur?.city === c.name ? 'primary' : ''}`}
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  disabled={isRefreshing}
                  onClick={() => {
                    setCityInput(c.name)
                    onSelectCity(c.name)
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <form
            className="comment-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (!cityInput.trim() || isRefreshing) return
              onSelectCity(cityInput.trim())
            }}
          >
            <input
              className="input-field"
              placeholder="輸入任何城市（如：東京、嘉義、宜蘭…）"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
            />
            <button
              type="submit"
              className="btn primary sm"
              disabled={isRefreshing || !cityInput.trim()}
            >
              查詢
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
