import { OTA_TOS_BASE_URL } from '../config/env'

const RELEASE_ROOT = 'https://github.com/vilab-orulink/Vinote-app-public/releases/download/'
const MAX_APK_BYTES = 1024 * 1024 * 1024

export type ApkUpdateAsset = { url: string; fallbackUrl?: string; bytes: number; sha256: string; apiUrl?: string }

export function isOfficialTosApkUrl(url: string, tosBaseUrl = OTA_TOS_BASE_URL): boolean {
  const base = tosBaseUrl.replace(/\/+$/, '')
  if (!/^https:\/\//i.test(base)) return false
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${escaped}/vinote/android/v?\\d+\\.\\d+\\.\\d+/[a-z0-9._-]+\\.apk$`, 'i').test(url)
}

export function isOfficialGithubApkUrl(url: string): boolean {
  return /^https:\/\/github\.com\/vilab-orulink\/Vinote-app-public\/releases\/download\/v?\d+\.\d+\.\d+\/[a-z0-9._-]+\.apk$/i.test(url)
}

/** Only exact official release assets (GitHub primary or Volcengine TOS mirror) with bounded size and digest are installable. */
export function validateApkAsset(value: unknown, tag: string, tosBaseUrl = OTA_TOS_BASE_URL): ApkUpdateAsset | null {
  if (!value || typeof value !== 'object' || !/^v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag)) return null
  const asset = value as Record<string, unknown>
  if (typeof asset.name !== 'string' || !/^[a-z0-9._-]+\.apk$/i.test(asset.name) ||
      typeof asset.size !== 'number' || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_APK_BYTES ||
      typeof asset.digest !== 'string' || !/^sha256:[a-f0-9]{64}$/i.test(asset.digest)) return null

  const githubUrl = `${RELEASE_ROOT}${tag}/${asset.name}`
  const base = tosBaseUrl.replace(/\/+$/, '')
  const tosUrl = /^https:\/\//i.test(base) ? `${base}/vinote/android/${tag}/${asset.name}` : ''
  const url = asset.browser_download_url
  if (url !== githubUrl && (!tosUrl || url !== tosUrl)) return null

  const apiUrl = url === githubUrl && typeof asset.id === 'number' && Number.isSafeInteger(asset.id) && asset.id > 0
    ? `https://api.github.com/repos/vilab-orulink/Vinote-app-public/releases/assets/${asset.id}` : undefined
  const fallbackUrl = url === githubUrl && tosUrl ? tosUrl : undefined
  return {
    url,
    ...(fallbackUrl ? { fallbackUrl } : {}),
    bytes: asset.size,
    sha256: asset.digest.slice(7).toLowerCase(),
    ...(apiUrl ? { apiUrl } : {}),
  }
}

export function verifyApkHash(expected: string, actual: string) {
  return /^[a-f0-9]{64}$/i.test(expected) && /^[a-f0-9]{64}$/i.test(actual) && expected.toLowerCase() === actual.toLowerCase()
}
