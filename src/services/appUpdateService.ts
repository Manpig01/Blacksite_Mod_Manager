import { APP_VERSION } from '../constants/appVersion';
import { compareVersionsDesc } from '../utils/versionUtils';

export const DEFAULT_GITHUB_REPO = 'Manpig01/Blacksite_Mod_Manager';

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

export interface AppUpdateCheckResult {
  repoSlug: string;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  releaseName: string;
  publishedAt: string | null;
  notesSnippet: string;
  tauriSetupUrl: string | null;
  tauriPortableUrl: string | null;
  checkedAt: string;
}

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function sanitizeRepoSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '');
  return REPO_SLUG_REGEX.test(cleaned) ? cleaned : DEFAULT_GITHUB_REPO;
}

export function isValidRepoSlug(raw: string): boolean {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '');
  return REPO_SLUG_REGEX.test(cleaned);
}

function isSafeGitHubHttpsUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' ||
        parsed.hostname === 'objects.githubusercontent.com' ||
        parsed.hostname.endsWith('.github.com'))
    );
  } catch {
    return false;
  }
}

export function normalizeReleaseVersion(tag: string): string {
  return tag
    .trim()
    .replace(/^[vV\s]+/, '')
    .replace(/-(rust|tauri|electron)$/i, '')
    .trim();
}

export function isNewerAppVersion(candidateTag: string, currentVersion: string = APP_VERSION): boolean {
  const candidate = normalizeReleaseVersion(candidateTag);
  const current = normalizeReleaseVersion(currentVersion);
  if (!candidate || !current) return false;
  // compareVersionsDesc returns < 0 when first arg is strictly higher than second arg
  return compareVersionsDesc(candidate, current) < 0;
}

function pickAssetUrl(assets: GitHubReleaseAsset[], matcher: (lowerName: string) => boolean): string | null {
  for (const asset of assets) {
    if (!asset || typeof asset.name !== 'string') continue;
    if (matcher(asset.name.toLowerCase()) && isSafeGitHubHttpsUrl(asset.browser_download_url)) {
      return asset.browser_download_url;
    }
  }
  return null;
}

export async function checkForAppUpdate(
  repoInput: string = DEFAULT_GITHUB_REPO,
  currentVersion: string = APP_VERSION
): Promise<AppUpdateCheckResult> {
  const repoSlug = sanitizeRepoSlug(repoInput);
  const apiUrl = `https://api.github.com/repos/${repoSlug}/releases/latest`;
  const fallbackReleasesUrl = `https://github.com/${repoSlug}/releases`;

  const response = await fetch(apiUrl, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (response.status === 404) {
    throw new Error(`No published GitHub releases found yet for ${repoSlug}.`);
  }
  if (response.status === 403) {
    throw new Error('GitHub API rate limit reached. Try again in a few minutes.');
  }
  if (!response.ok) {
    throw new Error(`GitHub Releases returned HTTP ${response.status}.`);
  }

  const data = (await response.json()) as {
    tag_name?: unknown;
    name?: unknown;
    html_url?: unknown;
    published_at?: unknown;
    body?: unknown;
    assets?: unknown;
  };

  const tagName = typeof data.tag_name === 'string' ? data.tag_name : '';
  if (!tagName) {
    throw new Error('Latest GitHub release response is missing a version tag.');
  }

  const latestVersion = normalizeReleaseVersion(tagName);
  const releaseUrl = isSafeGitHubHttpsUrl(data.html_url) ? data.html_url : fallbackReleasesUrl;
  const releaseName = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : `v${latestVersion}`;
  const publishedAt = typeof data.published_at === 'string' ? data.published_at : null;
  const rawBody = typeof data.body === 'string' ? data.body.trim() : '';
  const notesSnippet = rawBody
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .slice(0, 4)
    .join('\n')
    .slice(0, 360);

  const assets: GitHubReleaseAsset[] = Array.isArray(data.assets)
    ? data.assets.filter(
        (a): a is GitHubReleaseAsset =>
          Boolean(a) && typeof a === 'object' && typeof (a as GitHubReleaseAsset).name === 'string'
      )
    : [];

  const tauriSetupUrl = pickAssetUrl(
    assets,
    (n) => (n.endsWith('.exe') || n.endsWith('.msi')) && !n.includes('portable')
  );
  const tauriPortableUrl = pickAssetUrl(
    assets,
    (n) => n.endsWith('.exe') && n.includes('portable')
  );

  return {
    repoSlug,
    currentVersion,
    latestVersion,
    hasUpdate: isNewerAppVersion(latestVersion, currentVersion),
    releaseUrl,
    releaseName,
    publishedAt,
    notesSnippet,
    tauriSetupUrl,
    tauriPortableUrl,
    checkedAt: new Date().toISOString(),
  };
}
