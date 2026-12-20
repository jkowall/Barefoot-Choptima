import { lazy, Suspense, useSyncExternalStore } from "react";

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

const REPOSITORY_URL = "https://github.com/jkowall/Barefoot-Choptima";

const PROJECT_LINKS = [
  { label: "GitHub", href: REPOSITORY_URL },
  { label: "Apache 2.0 license", href: `${REPOSITORY_URL}/blob/main/LICENSE` },
  { label: "Report an issue", href: `${REPOSITORY_URL}/issues/new/choose` },
] as const;

const LEGAL_LINKS = [
  { label: "Privacy", href: "/privacy/" },
  { label: "Terms", href: "/terms/" },
  { label: "Support", href: "/support/" },
] as const;

// Phase 0 placeholder. The checklist runner replaces this page in phase 1.
export default function App() {
  const hash = useHash();
  if (Gallery && hash === GALLERY_HASH) {
    return (
      <Suspense fallback={<p className="bf-sr-only" role="status">Loading the component gallery</p>}>
        <Gallery />
      </Suspense>
    );
  }
  return (
    <main className="bf-placeholder">
      <img className="bf-placeholder__logo" src="/logo.webp" alt="" width={192} height={192} />
      <p className="bf-eyebrow">In development</p>
      <h1>Barefoot Choptima</h1>
      <p className="bf-placeholder__lede">
        Digital checklists for the O2ptima CM rebreather: assembly, survival, preflight, and post dive. Offline first, on
        the web, iOS, and Android.
      </p>
      <p className="bf-placeholder__notice" role="note">
        Unofficial. Not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist is authoritative.
      </p>
      <footer className="bf-placeholder__footer">
        <span>Version {__APP_VERSION__}</span>
        <nav aria-label="Project links">
          {PROJECT_LINKS.map(({ label, href }) => (
            <a key={href} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} (opens in a new tab)`}>
              {label}
            </a>
          ))}
        </nav>
        <nav aria-label="Legal">
          {LEGAL_LINKS.map(({ label, href }) => (
            <a key={href} href={href}>{label}</a>
          ))}
        </nav>
      </footer>
    </main>
  );
}
