import { DocumentIcon, EmptyState, UnofficialNotice } from "../ui";
import { PLACEHOLDER, SETTINGS_PAGE } from "./words";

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

/** A screen that is not part of this build: Cells, Status, and History. */
export function NotBuilt() {
  return (
    <EmptyState icon={<DocumentIcon />} title={PLACEHOLDER.title}>
      {PLACEHOLDER.body}
    </EmptyState>
  );
}

/**
 * Settings, as far as this build goes: the unofficial notice, storage, and About. The editable
 * settings arrive with the Settings screen.
 */
export function SettingsPage() {
  return (
    <div className="bf-screen">
      <UnofficialNotice />
      <section aria-labelledby="settings-storage" className="bf-panel">
        <h2 className="bf-panel__title" id="settings-storage">{SETTINGS_PAGE.storageTitle}</h2>
        <p>{SETTINGS_PAGE.storageBody}</p>
      </section>
      <section aria-labelledby="settings-about" className="bf-panel">
        <h2 className="bf-panel__title" id="settings-about">{SETTINGS_PAGE.aboutTitle}</h2>
        <p className="bf-reading">{SETTINGS_PAGE.version(__APP_VERSION__)}</p>
        <nav aria-label={SETTINGS_PAGE.projectLinks} className="bf-link-list">
          {PROJECT_LINKS.map(({ label, href }) => (
            <a aria-label={`${label} (${SETTINGS_PAGE.newTab})`} href={href} key={href} rel="noopener noreferrer" target="_blank">{label}</a>
          ))}
        </nav>
        <nav aria-label={SETTINGS_PAGE.legal} className="bf-link-list">
          {LEGAL_LINKS.map(({ label, href }) => <a href={href} key={href}>{label}</a>)}
        </nav>
      </section>
    </div>
  );
}
