import { lazy, Suspense, useSyncExternalStore } from "react";
import { AppRoot } from "./app/AppRoot";

// The component gallery (mock data only) is a review surface. It exists in development, and in a
// build made with VITE_GALLERY=1; otherwise Vite drops it, so it is neither in the production
// bundle nor in the offline cache. Where it exists it loads on demand at #/gallery.
const GALLERY_ENABLED = import.meta.env.DEV || import.meta.env.VITE_GALLERY === "1";
const Gallery = GALLERY_ENABLED ? lazy(() => import("./gallery/Gallery")) : null;
const GALLERY_HASH = "#/gallery";

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function useHash(): string {
  return useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
}

export default function App() {
  const hash = useHash();
  if (Gallery && hash === GALLERY_HASH) {
    return (
      <Suspense fallback={<p className="bf-sr-only" role="status">Loading the component gallery</p>}>
        <Gallery />
      </Suspense>
    );
  }
  return <AppRoot />;
}
