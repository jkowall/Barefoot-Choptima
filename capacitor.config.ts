import type { CapacitorConfig } from "@capacitor/cli";

// The native iOS and Android shells are added in a later phase. The app ID is fixed now so that
// store records, RevenueCat products, and sign-in configuration can be created against it.
const config: CapacitorConfig = {
  appId: "com.trimixblender.barefootchoptima",
  appName: "Barefoot Choptima",
  webDir: "dist",
};

export default config;
