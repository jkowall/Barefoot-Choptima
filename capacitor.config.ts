import type { CapacitorConfig } from "@capacitor/cli";

// The app ID is fixed so that store records, RevenueCat products, and sign-in configuration can be
// created against it. Never change it.
const config: CapacitorConfig = {
  appId: "com.trimixblender.barefootchoptima",
  appName: "Barefoot Choptima",
  webDir: "dist",
  // The app background (#0c0b09), shown behind the web view before the first paint.
  backgroundColor: "#0c0b09",
  plugins: {
    SystemBars: {
      // The default theme is dark, so the system bars use light text and icons on both platforms.
      // When the light theme lands, a theme switch must update this at run time.
      style: "DARK",
      initialViewportFitValueHint: "cover",
    },
  },
};

export default config;
