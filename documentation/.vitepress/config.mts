// The documentation site: documentation/ built with VitePress and published to GitHub Pages from main.
// See documentation/releasing.md for how the site and the app are versioned.
import { existsSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import type { DefaultTheme, MarkdownRenderer, UserConfig } from "vitepress";

const REPOSITORY = "https://github.com/jkowall/Barefoot-Choptima";
const APP_URL = "https://choptima.barefootdive.app/";
// Nothing is released or deployed yet. Set this to true in the release pull request (documentation/releasing.md).
const APP_LIVE = false;
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SITE_DIR = "documentation";
// Folders inside documentation/ that the site leaves out. Links into them go to GitHub.
const EXCLUDED = ["briefs/"];
// Root files the site shows as pages, through the wrapper pages beside this folder.
const ROOT_PAGES: Readonly<Record<string, string>> = {
  "CHANGELOG.md": "/changelog",
  "CODE_OF_CONDUCT.md": "/code-of-conduct",
  "CONTRIBUTING.md": "/contributing",
  "ROADMAP.md": "/roadmap",
  "SECURITY.md": "/security",
};

const { version } = JSON.parse(readFileSync(posix.join(ROOT, "package.json"), "utf8")) as { version: string };
// A custom domain later only changes this value.
const base = process.env.DOCS_BASE ?? "/Barefoot-Choptima/";

function githubUrl(repoPath: string, suffix: string): string {
  const absolute = posix.join(ROOT, repoPath);
  const folder = repoPath === "" || repoPath.endsWith("/") || (existsSync(absolute) && statSync(absolute).isDirectory());
  return `${REPOSITORY}/${folder ? "tree" : "blob"}/main/${repoPath.replace(/\/$/, "")}${suffix}`;
}

/**
 * Pages are written so their links work on GitHub. Relative links that leave documentation/ go to the
 * matching site page (the root files in ROOT_PAGES) or to the file on GitHub at main. A page that sets
 * `repoLinks: true` includes a root file, so its links are read from the repository root.
 */
function repositoryLinks(md: MarkdownRenderer): void {
  md.core.ruler.push("repository_links", (state) => {
    const env = state.env as { relativePath?: string; frontmatter?: { repoLinks?: unknown } };
    const fromRoot = env.frontmatter?.repoLinks === true;
    const fromDir = fromRoot ? "" : posix.join(SITE_DIR, posix.dirname(env.relativePath ?? "index.md"));
    for (const block of state.tokens) {
      for (const token of block.children ?? []) {
        const href = token.type === "link_open" ? token.attrGet("href") : null;
        if (!href || href.startsWith("#") || href.startsWith("/") || /^[a-z][a-z\d+.-]*:/i.test(href)) continue;
        const cut = href.search(/[?#]/);
        const target = cut === -1 ? href : href.slice(0, cut);
        const suffix = cut === -1 ? "" : href.slice(cut);
        const repoPath = posix.normalize(posix.join(fromDir, target)).replace(/^\.\/?/, "");
        if (repoPath === ".." || repoPath.startsWith("../")) continue;
        if (`${repoPath}/`.startsWith(`${SITE_DIR}/`)) {
          const sitePath = repoPath.slice(SITE_DIR.length + 1);
          if (!EXCLUDED.some((folder) => `${sitePath}/`.startsWith(folder))) {
            // A page of the site: VitePress resolves it, once a root-relative link is made absolute.
            if (fromRoot) token.attrSet("href", `/${sitePath}${suffix}`);
            continue;
          }
        }
        const page = ROOT_PAGES[repoPath];
        token.attrSet("href", page === undefined ? githubUrl(repoPath, suffix) : page + suffix);
      }
    }
  });
}

const guide: DefaultTheme.SidebarItem = {
  text: "User guide",
  items: [
    { text: "Getting started", link: "/guide/getting-started" },
    { text: "Today", link: "/guide/today" },
    { text: "Running a list", link: "/guide/running-a-list" },
    { text: "Cells", link: "/guide/cells" },
    { text: "Maintenance", link: "/guide/maintenance" },
    { text: "Status", link: "/guide/status" },
    { text: "3D rig explorer", link: "/rig" },
    { text: "History and build sheets", link: "/guide/history" },
    { text: "Settings and your records", link: "/guide/settings" },
    { text: "Account and sync", link: "/guide/account-and-sync" },
    { text: "Safety and limits", link: "/guide/safety-and-limits" },
    { text: "Questions", link: "/guide/faq" },
    { text: "Glossary", link: "/guide/glossary" },
  ],
};

const project: DefaultTheme.SidebarItem = {
  text: "Project",
  items: [
    { text: "Features", link: "/features" },
    { text: "Changelog", link: "/changelog" },
    { text: "Roadmap", link: "/roadmap" },
    { text: "Contributing", link: "/contributing" },
    { text: "Security policy", link: "/security" },
    { text: "Code of conduct", link: "/code-of-conduct" },
  ],
};

const technical: DefaultTheme.SidebarItem = {
  text: "Technical documents",
  collapsed: true,
  items: [
    { text: "Overview", link: "/developers" },
    { text: "Architecture", link: "/architecture" },
    { text: "Screens and flows", link: "/flows" },
    { text: "Run engine", link: "/engine" },
    { text: "Cells", link: "/cells" },
    { text: "Maintenance reminders", link: "/reminders" },
    { text: "Checklist content", link: "/checklist-content" },
    { text: "Step notes", link: "/step-notes" },
    { text: "Storage", link: "/storage" },
    { text: "Backend", link: "/backend" },
    { text: "Sync", link: "/sync" },
    { text: "Native shells", link: "/native" },
    { text: "Data and permissions", link: "/permissions" },
    { text: "Configuration", link: "/variables" },
    { text: "Deployment", link: "/deployment" },
    { text: "Tests", link: "/tests" },
    { text: "Releasing", link: "/releasing" },
  ],
};

const technicalPages = technical.items?.map((item) => item.link?.slice(1)).join("|") ?? "";

export default {
  base,
  lang: "en-US",
  title: "Barefoot Choptima",
  description:
    "User guide and technical documentation for Barefoot Choptima, an unofficial digital checklist for the Dive Rite O2ptima CM rebreather.",
  srcExclude: ["briefs/**"],
  cleanUrls: true,
  sitemap: { hostname: `https://jkowall.github.io${base}` },
  head: [["link", { rel: "icon", type: "image/png", href: `${base}favicon.png` }]],
  markdown: { config: repositoryLinks },
  themeConfig: {
    logo: { src: "/logo.png", alt: "" },
    nav: [
      { text: "Guide", link: "/guide/getting-started", activeMatch: "^/guide/" },
      { text: "Features", link: "/features" },
      { text: "Developers", link: "/developers", activeMatch: `^/(${technicalPages})$` },
      {
        text: `v${version}`,
        items: [
          { text: "Changelog", link: "/changelog" },
          { text: "Roadmap", link: "/roadmap" },
          { text: "How releases work", link: "/releasing" },
        ],
      },
      APP_LIVE
        ? { text: "Open the app", link: APP_URL }
        : { text: "Web app: not live yet", link: "/releasing#what-deploys-and-when" },
    ],
    sidebar: [guide, project, technical],
    socialLinks: [{ icon: "github", link: REPOSITORY, ariaLabel: "Source code on GitHub" }],
    search: { provider: "local" },
    editLink: { pattern: `${REPOSITORY}/edit/main/documentation/:path`, text: "Suggest a change to this page" },
    outline: { level: [2, 3], label: "On this page" },
    externalLinkIcon: true,
    footer: {
      message:
        "Unofficial. Not affiliated with or endorsed by Dive Rite; the manufacturer's current checklist is authoritative.",
      copyright: "Apache 2.0 license",
    },
  },
} satisfies UserConfig<DefaultTheme.Config>;
