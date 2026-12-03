import { Capacitor, type PluginListenerHandle, registerPlugin } from '@capacitor/core'

export interface UpdateCheckResult {
  hasUpdate: boolean
  currentVersionCode: number
  currentVersionName: string
  latestVersionCode: number
  latestVersionName: string
  apkUrl: string
  sha256?: string
  notes: string
  publishedAt: string
}

export interface DownloadProgressEvent {
  percent: number
  downloadedMb: string
  totalMb: string
}

interface FishUpdaterPluginInterface {
  getAppVersion: () => Promise<{ versionCode: number; versionName: string }>
  checkForUpdate: (opts?: { metaUrl?: string }) => Promise<UpdateCheckResult>
  downloadAndInstall: (opts: {
    apkUrl: string
    expectedSha256?: string
  }) => Promise<{ needsInstallPermission: boolean; started: boolean }>
  addListener: (
    eventName: 'downloadProgress',
    listenerFunc: (event: DownloadProgressEvent) => void
  ) => Promise<PluginListenerHandle>
}

const FishUpdater = registerPlugin<FishUpdaterPluginInterface>('FishUpdater')

export async function getInstalledAppVersion(): Promise<{
  isNative: boolean
  versionCode: number
  versionName: string
}> {
  if (!Capacitor.isNativePlatform()) {
    return { isNative: false, versionCode: 0, versionName: 'Web PWA' }
  }
  try {
    const v = await FishUpdater.getAppVersion()
    return {
      isNative: true,
      versionCode: v.versionCode,
      versionName: v.versionName,
    }
  } catch {
    return { isNative: true, versionCode: 0, versionName: '1.1.0' }
  }
}

export async function checkAppUpdate(): Promise<UpdateCheckResult | null> {
  if (!Capacitor.isNativePlatform()) return null
  return FishUpdater.checkForUpdate()
}

export async function downloadAndInstallUpdate(
  apkUrl: string,
  onProgress?: (ev: DownloadProgressEvent) => void,
  expectedSha256?: string
): Promise<{ needsInstallPermission: boolean; started: boolean }> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('網頁版重新整理即可自動取得最新版本！')
  }
  let handle: PluginListenerHandle | null = null
  if (onProgress) {
    handle = await FishUpdater.addListener('downloadProgress', onProgress)
  }
  try {
    return await FishUpdater.downloadAndInstall({ apkUrl, expectedSha256 })
  } finally {
    if (handle) {
      await handle.remove()
    }
  }
}
