import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { LocalNotifications } from '@capacitor/local-notifications'
import { StatusBar, Style } from '@capacitor/status-bar'

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform()
}

export async function hapticTap(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Medium })
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(14)
    }
  } catch {
    // ignore
  }
}

export async function hapticPet(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Light })
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(8)
    }
  } catch {
    // ignore
  }
}

export async function hapticFeed(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.notification({ type: NotificationType.Success })
    } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([12, 35, 18])
    }
  } catch {
    // ignore
  }
}

export async function syncNativeStatusBar(isDark: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light })
    await StatusBar.setBackgroundColor({ color: isDark ? '#0E1729' : '#EAF4FF' })
  } catch {
    // ignore
  }
}

const DAILY_NOTIFICATION_IDS = [7001, 7002, 7003]

export async function scheduleDailyFishNotifications(
  fishName: string,
  callsign: string
): Promise<{ ok: boolean; message: string }> {
  const safeName = fishName.trim() || 'Aibo 大肥魚'
  const safeCall = callsign.trim() || '魚片'

  if (!Capacitor.isNativePlatform()) {
    return {
      ok: false,
      message: '定時推送通知在安裝 Android APK 後即可自動啟用！',
    }
  }

  try {
    const perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') {
      return { ok: false, message: '尚未授權手機通知權限，請到系統設定開啟通知。' }
    }

    await LocalNotifications.cancel({
      notifications: DAILY_NOTIFICATION_IDS.map((id) => ({ id })),
    })

    await LocalNotifications.schedule({
      notifications: [
        {
          id: 7001,
          title: `🍚 ${safeName} 喊餓了！`,
          body: `${safeCall}午安！到飯點囉，本鯨肚子咕嚕咕嚕叫，快來餵我吃白飯！`,
          schedule: { on: { hour: 12, minute: 15 }, allowWhileIdle: true },
        },
        {
          id: 7002,
          title: `🫧 ${safeName} 在水族箱冒泡`,
          body: `忙完一天了吧${safeCall}？本大肥魚剛游完一圈，來報告今天發生什麼事～`,
          schedule: { on: { hour: 21, minute: 30 }, allowWhileIdle: true },
        },
        {
          id: 7003,
          title: `🌙 ${safeName} 深夜巡邏抓包`,
          body: `都快半夜了${safeCall}還在滑手機喔？再不睡本鯨要生氣了（才不是擔心你！）`,
          schedule: { on: { hour: 23, minute: 45 }, allowWhileIdle: true },
        },
      ],
    })

    return { ok: true, message: '已排程每日 12:15 / 21:30 / 23:45 大肥魚主動通知！' }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '排程通知失敗',
    }
  }
}

export async function cancelDailyFishNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await LocalNotifications.cancel({
      notifications: DAILY_NOTIFICATION_IDS.map((id) => ({ id })),
    })
  } catch {
    // ignore
  }
}

export async function sendTestFishNotification(
  fishName: string,
  callsign: string
): Promise<{ ok: boolean; message: string }> {
  const safeName = fishName.trim() || 'Aibo 大肥魚'
  const safeCall = callsign.trim() || '魚片'

  if (!Capacitor.isNativePlatform()) {
    return {
      ok: false,
      message: '測試手機系統通知需在安裝後的 Android App 中執行。',
    }
  }

  try {
    const perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') {
      return { ok: false, message: '請先允許通知權限再測試。' }
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: 7099,
          title: `🐋 ${safeName} 戳了你一下`,
          body: `測試成功！${safeCall}別忘了餵本鯨吃白飯，我絕對沒有變胖喔 🍚`,
          schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
        },
      ],
    })
    return { ok: true, message: '已預約！請按 Home 鍵回到桌面，5 秒後就會跳出大肥魚通知 🔔' }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : '測試通知失敗' }
  }
}
