import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Application Android. Pas de « server.url » : le site compilé (dist/) est
 * embarqué dans l'application, qui s'ouvre donc même sans réseau.
 *
 * appId ne pourra PLUS changer après la première publication sur le Play Store.
 */
const config: CapacitorConfig = {
  appId: "sn.boromdaroutravel.app",
  appName: "BD Travel",
  webDir: "dist",
  backgroundColor: "#062859",
  plugins: {
    // Masqué par src/lib/native.ts une fois l'application prête
    SplashScreen: { launchAutoHide: false, backgroundColor: "#062859" },
    // Icônes claires dans la barre d'état ; les marges viennent de env(safe-area-inset-*)
    SystemBars: { insetsHandling: "native", style: "DARK" },
  },
};

export default config;
