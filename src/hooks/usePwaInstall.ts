import { useCallback, useEffect, useState } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

export function usePwaInstall(
  showToast: (text: string) => void,
  onFallbackOpenSettings: () => void
) {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalledPwa, setIsInstalledPwa] = useState(() => {
    if (typeof window === 'undefined') return false
    const nav = window.navigator as Navigator & { standalone?: boolean }
    return (
      window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
    )
  })

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    const onAppInstalled = () => {
      setInstallPrompt(null)
      setIsInstalledPwa(true)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [])

  const handleTriggerInstall = useCallback(async () => {
    if (!installPrompt) {
      onFallbackOpenSettings()
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null)
      showToast('📲 正在安裝 Aibo 大肥魚到手機主畫面！')
    }
  }, [installPrompt, onFallbackOpenSettings, showToast])

  return {
    installPrompt,
    isInstalledPwa,
    handleTriggerInstall,
  }
}
