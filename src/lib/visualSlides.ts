import { Platform } from 'react-native'
import { ApiError } from './errors'
import { generationBaseUrl, integrationJson } from './integration'
import { accessToken } from './supabase'

export const VISUAL_SLIDES_PROTOCOL = 'visual-slides/1'
export const CANONICAL_TASK_UUID_RE =
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const SLIDE_ID_RE = /^[A-Za-z0-9_-]{1,120}$/
const PNG_FILENAME_RE = /^[A-Za-z0-9_-]{1,120}\.png$/
const HEX_SHA_RE = /^[a-f0-9]{16,64}$/i
const MAX_SLIDES = 20

export type RawVisualSlidesStatus =
  | 'idle'
  | 'queued'
  | 'generating'
  | 'ready'
  | 'empty'
  | 'failed'

export interface VisualSlideItem {
  index: number
  id: string
  title: string
  caption: string
  targetHeading: string
  pngFilename: string
  imageUrl: string
  width: number
  height: number
  pngSha256: string | null
}

export interface ParsedVisualSlidesPayload {
  status: RawVisualSlidesStatus
  errorCode: string | null
  slides: VisualSlideItem[]
}

function isValidStatus(value: unknown): value is RawVisualSlidesStatus {
  return (
    value === 'idle' ||
    value === 'queued' ||
    value === 'generating' ||
    value === 'ready' ||
    value === 'empty' ||
    value === 'failed'
  )
}

export function parseVisualSlidesPayload(
  raw: unknown,
  taskId: string,
): ParsedVisualSlidesPayload | null {
  if (!CANONICAL_TASK_UUID_RE.test(taskId)) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (record.protocol !== VISUAL_SLIDES_PROTOCOL || record.task_id !== taskId) return null
  if (!isValidStatus(record.status) || !Array.isArray(record.slides)) return null

  const rawSlides = record.slides.slice(0, MAX_SLIDES)
  const slides: VisualSlideItem[] = []
  const seenIds = new Set<string>()
  const seenFiles = new Set<string>()

  for (const item of rawSlides) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const slide = item as Record<string, unknown>
    const id = typeof slide.id === 'string' ? slide.id : ''
    const pngFilename = typeof slide.png_filename === 'string' ? slide.png_filename : ''
    const imageUrl = typeof slide.image_url === 'string' ? slide.image_url : ''
    const title = typeof slide.title === 'string' ? slide.title.trim() : ''
    const caption = typeof slide.caption === 'string' ? slide.caption.trim() : ''
    const index = slide.index
    const expectedUrl = `/api/task/${taskId}/artifacts/visuals/${pngFilename}`

    if (
      !SLIDE_ID_RE.test(id) ||
      !PNG_FILENAME_RE.test(pngFilename) ||
      seenIds.has(id) ||
      seenFiles.has(pngFilename) ||
      imageUrl !== expectedUrl ||
      !title ||
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index <= 0
    ) {
      continue
    }

    seenIds.add(id)
    seenFiles.add(pngFilename)

    const rawWidth = slide.width
    const rawHeight = slide.height
    const width =
      typeof rawWidth === 'number' && Number.isInteger(rawWidth) && rawWidth > 0 && rawWidth <= 16384
        ? rawWidth
        : 3200
    const height =
      typeof rawHeight === 'number' && Number.isInteger(rawHeight) && rawHeight > 0 && rawHeight <= 16384
        ? rawHeight
        : 1800
    const pngSha256 =
      typeof slide.png_sha256 === 'string' && HEX_SHA_RE.test(slide.png_sha256)
        ? slide.png_sha256
        : null
    const targetHeading =
      typeof slide.target_heading === 'string' ? slide.target_heading.trim() : ''

    slides.push({
      index,
      id,
      title,
      caption: caption || title,
      targetHeading,
      pngFilename,
      imageUrl,
      width,
      height,
      pngSha256,
    })
  }

  slides.sort((left, right) => left.index - right.index)

  if (record.status === 'ready' && slides.length === 0) {
    return null
  }

  return {
    status: record.status,
    errorCode: typeof record.error_code === 'string' && record.error_code ? record.error_code : null,
    slides,
  }
}

export function slideImagePath(slide: VisualSlideItem): string {
  return slide.pngSha256 ? `${slide.imageUrl}?v=${slide.pngSha256.slice(0, 12)}` : slide.imageUrl
}

export function visualSlideImageSource(slide: VisualSlideItem, token: string) {
  const base = generationBaseUrl.replace(/\/+$/, '')
  return {
    uri: `${base}${slideImagePath(slide)}`,
    ...(token
      ? {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-VINote-Client': 'mobile',
            'X-VINote-Platform': Platform.OS,
          },
        }
      : {}),
  }
}

export function visualSlideErrorStatus(cause: unknown): number | null {
  if (cause instanceof ApiError) return cause.status
  if (
    cause &&
    typeof cause === 'object' &&
    'status' in cause &&
    typeof (cause as { status?: unknown }).status === 'number'
  ) {
    return (cause as { status: number }).status
  }
  return null
}

export function mapVisualSlideErrorCode(errorCode: string | null): string {
  switch (errorCode) {
    case 'renderer_unavailable':
      return '当前服务端暂不支持视觉幻灯片渲染。'
    case 'llm_unavailable':
      return '当前纪要缺少可用的总结模型配置，暂无法生成视觉幻灯片。'
    case 'llm_plan_failed':
      return '模型未能规划出有效的图解方案，请稍后重试。'
    case 'render_failed':
      return '视觉幻灯片渲染失败，请重试。'
    default:
      return '视觉幻灯片生成失败，请重试。'
  }
}

export async function readVisualSlides(
  taskId: string,
  owner?: string,
  guard?: () => void,
): Promise<ParsedVisualSlidesPayload | null> {
  if (!CANONICAL_TASK_UUID_RE.test(taskId)) return null
  const raw = await integrationJson<unknown>(
    `/api/task/${encodeURIComponent(taskId)}/visual-slides`,
    { method: 'GET' },
    owner,
    20000,
    guard,
  )
  return parseVisualSlidesPayload(raw, taskId)
}

export async function triggerVisualSlides(
  taskId: string,
  force = false,
  owner?: string,
  guard?: () => void,
): Promise<ParsedVisualSlidesPayload | null> {
  if (!CANONICAL_TASK_UUID_RE.test(taskId)) return null
  const raw = await integrationJson<unknown>(
    `/api/task/${encodeURIComponent(taskId)}/visual-slides`,
    {
      method: 'POST',
      body: JSON.stringify({ force }),
    },
    owner,
    30000,
    guard,
  )
  return parseVisualSlidesPayload(raw, taskId)
}

export async function readVisualSlideAuthToken(owner: string): Promise<string> {
  try {
    return await accessToken(false, owner)
  } catch {
    return ''
  }
}
