import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gradescan.app',
  appName: 'GradeScan',
  webDir: 'dist',
  plugins: {
    ScreenOrientation: {
      // Configure default screen orientation for Android native container
    }
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
