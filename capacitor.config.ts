import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gradescan.app',
  appName: 'GradeScan',
  webDir: 'dist',
  plugins: {
    ScreenOrientation: {
      // Configure default screen orientation for Android & iOS native containers
    }
  },
  ios: {
    contentInset: 'never'
  },
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor'
  }
};

export default config;
