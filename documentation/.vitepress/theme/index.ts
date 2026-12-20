// The default theme without its bundled Inter font: the site uses the app's Jost and IBM Plex, installed locally,
// so no page loads a font from another host.
import DefaultTheme from "vitepress/theme-without-fonts";
import "@fontsource/jost/latin-500.css";
import "@fontsource/jost/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./custom.css";

export default DefaultTheme;
