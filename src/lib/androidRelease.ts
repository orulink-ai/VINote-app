import { OTA_TOS_BASE_URL } from '../config/env'

const REPOSITORY = 'https://github.com/vilab-orulink/Vinote-app-public'
const RELEASE_API = 'https://api.github.com/repos/vilab-orulink/Vinote-app-public/releases/latest'
const RELEASE_MANIFEST = 'https://raw.githubusercontent.com/vilab-orulink/Vinote-app-public/main/latest.json'

export function tosAndroidManifestUrl(tosBaseUrl = OTA_TOS_BASE_URL): string {
  const base = tosBaseUrl.replace(/\/+$/, '')
  return /^https:\/\//i.test(base) ? `${base}/vinote/android/latest.json` : ''
}

export function tosAndroidDownloadPrefix(tag: string, tosBaseUrl = OTA_TOS_BASE_URL): string {
  const base = tosBaseUrl.replace(/\/+$/, '')
  return /^https:\/\//i.test(base) ? `${base}/vinote/android/${tag}/` : ''
}

/**
 * Primary: GitHub Releases API (with raw manifest fallback on rate-limit).
 * Fallback: Volcengine TOS mirror (`vinote/android/latest.json`) when GitHub is unreachable
 * (e.g. mobile devices without VPN in mainland China).
 */
export async function requestAndroidRelease(
  request: typeof fetch,
  signal: AbortSignal,
  tosBaseUrl = OTA_TOS_BASE_URL,
): Promise<Response> {
  const options: RequestInit = { headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', signal }
  const tosUrl = tosAndroidManifestUrl(tosBaseUrl)
  try {
    let response = await request(RELEASE_API, options)
    if (response.status === 403 || response.status === 429) {
      response = await request(RELEASE_MANIFEST, options)
    }
    if (response.ok || response.status === 404 || !tosUrl) {
      return response
    }
  } catch (error) {
    if (!tosUrl || signal.aborted) throw error
  }
  return request(tosUrl, { headers: { Accept: 'application/json' }, credentials: 'omit', signal })
}

export type AndroidRelease = {
  version: string
  notes: string
  pageUrl: string
  apkUrl: string
  fallbackApkUrl?: string
  source?: 'github' | 'tos'
}

export async function checkAndroidRelease(currentVersion: string, request: typeof fetch = fetch): Promise<AndroidRelease | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await requestAndroidRelease(request, controller.signal)
    if (response.status === 404) return null
    if (!response.ok) throw new Error('更新服务暂不可用，请稍后重试')
    return parseAndroidRelease(await response.json(), currentVersion)
  } finally { clearTimeout(timer) }
}

export function compareVersions(a: string, b: string): number {
  const parse = (value: string) => {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) throw new Error('版本号格式无效')
    const parts = value.split('.').map(Number)
    if (!parts.every(Number.isSafeInteger)) throw new Error('版本号格式无效')
    return parts
  }
  const left = parse(a), right = parse(b)
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1
  return 0
}

export function parseAndroidRelease(
  value: unknown,
  currentVersion: string,
  tosBaseUrl = OTA_TOS_BASE_URL,
): AndroidRelease | null {
  if (!value || typeof value !== 'object') return null
  const release = value as Record<string, unknown>
  if (release.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string') return null
  const tag = release.tag_name, version = tag.startsWith('v') ? tag.slice(1) : tag
  try { if (compareVersions(version, currentVersion) <= 0) return null } catch { return null }
  if (!Array.isArray(release.assets)) return null

  const githubPageUrl = `${REPOSITORY}/releases/tag/${tag}`
  const githubPrefix = `${REPOSITORY}/releases/download/${tag}/`
  const tosPrefix = tosAndroidDownloadPrefix(tag, tosBaseUrl)
  const isTosRelease = release.source === 'tos' && Boolean(tosPrefix)

  if (!isTosRelease && release.html_url !== githubPageUrl) return null

  const apk = release.assets.find((item: unknown) => {
    if (!item || typeof item !== 'object') return false
    const asset = item as Record<string, unknown>
    if (typeof asset.name !== 'string' || !/^[A-Za-z0-9._-]+\.apk$/i.test(asset.name)) return false
    const expectedPrefix = isTosRelease ? tosPrefix : githubPrefix
    return asset.browser_download_url === `${expectedPrefix}${asset.name}`
  }) as { name: string; browser_download_url: string } | undefined

  if (!apk) return null
  const fallbackApkUrl = !isTosRelease && tosPrefix ? `${tosPrefix}${apk.name}` : undefined
  return {
    version,
    notes: typeof release.body === 'string' ? release.body : '',
    pageUrl: isTosRelease ? apk.browser_download_url : githubPageUrl,
    apkUrl: apk.browser_download_url,
    ...(fallbackApkUrl ? { fallbackApkUrl } : {}),
    source: isTosRelease ? 'tos' : 'github',
  }
}
