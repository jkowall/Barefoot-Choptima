import type { CapacitorConfig } from "@capacitor/cli";

// The app ID is fixed so that store records, RevenueCat products, and sign-in configuration can be
// created against it. Never change it.
const config: CapacitorConfig = {
  appId: "com.trimixblender.barefootchoptima",
  appName: "Barefoot Choptima",
  webDir: "dist",
  // The app background (#131615), shown behind the web view before the first paint.
  backgroundColor: "#131615",
  plugins: {
    SystemBars: {
      // Light text and icons over the dark launch screen. Once the app shows, applySystemBars
      // (src/platform/systemBars.ts) sets each bar for what is under it.
      style: "DARK",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
