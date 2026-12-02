import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.aibofatfish.app',
  appName: 'Aibo 大肥魚',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#0D1628',
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      iconColor: '#1B7EF2',
    },
  },
}

export default config
