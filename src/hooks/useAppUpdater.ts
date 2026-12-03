import { useCallback, useEffect, useState } from 'react'
import {
  checkAppUpdate,
  downloadAndInstallUpdate,
  type DownloadProgressEvent,
  type UpdateCheckResult,
} from '../services/updaterBridge'

export function useAppUpdater(showToast: (text: string) => void) {
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [downloadingUpdate, setDownloadingUpdate] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressEvent | null>(null)

  // Silent background update check 2.5s after launch on Android APK
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkAppUpdate()
        .then((res) => {
          if (res?.hasUpdate) {
            setUpdateInfo(res)
          }
        })
        .catch(() => {
          // silent fail when offline
        })
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [])

  const handleCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true)
    try {
      const res = await checkAppUpdate()
      if (!res) {
        showToast('網頁版重新整理即可自動取得最新版本！')
        return
      }
      setUpdateInfo(res)
      setUpdateBannerDismissed(false)
      if (res.hasUpdate) {
        showToast(`✨ 發現新版 v${res.latestVersionName}！可直接點一鍵更新`)
      } else {
        showToast(`✅ 目前已經是最新版本（v${res.currentVersionName}）`)
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '檢查更新失敗')
    } finally {
      setCheckingUpdate(false)
    }
  }, [showToast])

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo?.apkUrl || downloadingUpdate) return
    setDownloadingUpdate(true)
    setDownloadProgress({ percent: 0, downloadedMb: '0.0', totalMb: '' })
    try {
      const res = await downloadAndInstallUpdate(
        updateInfo.apkUrl,
        (ev) => {
          setDownloadProgress(ev)
        },
        updateInfo.sha256
      )
      if (res.needsInstallPermission) {
        showToast('請先開啟「允許來自此來源的應用程式」權限，再點一次更新！')
      } else if (res.started) {
        showToast('📦 下載並校驗完成！請在彈出的系統視窗點「更新」')
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '下載更新失敗')
    } finally {
      setDownloadingUpdate(false)
    }
  }, [updateInfo, downloadingUpdate, showToast])

  return {
    updateInfo,
    updateBannerDismissed,
    setUpdateBannerDismissed,
    checkingUpdate,
    downloadingUpdate,
    downloadProgress,
    handleCheckUpdate,
    handleInstallUpdate,
  }
}
