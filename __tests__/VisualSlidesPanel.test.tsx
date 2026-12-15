import React from 'react'
import { Alert, Image, Modal } from 'react-native'
import Renderer, { act } from 'react-test-renderer'
import { VisualSlidesPanel } from '../src/components/VisualSlidesPanel'
import {
  parseVisualSlidesPayload,
  readVisualSlideAuthToken,
  readVisualSlides,
  triggerVisualSlides,
} from '../src/lib/visualSlides'
import { ApiError } from '../src/lib/errors'

jest.mock('../src/lib/storage', () => ({
  readAccountId: jest.fn(async () => 'owner-1'),
}))
jest.mock('../src/lib/visualSlides', () => {
  const actual = jest.requireActual('../src/lib/visualSlides')
  return {
    ...actual,
    readVisualSlides: jest.fn(),
    triggerVisualSlides: jest.fn(),
    readVisualSlideAuthToken: jest.fn(async () => 'jwt-token-123'),
  }
})

const TASK_ID = '11111111-2222-3333-4444-555555555555'

afterEach(() => {
  jest.clearAllMocks()
})

test('parseVisualSlidesPayload validates protocol, task_id, and slide paths strictly', () => {
  expect(parseVisualSlidesPayload(null, TASK_ID)).toBeNull()
  expect(
    parseVisualSlidesPayload(
      { protocol: 'visual-slides/1', task_id: 'other', status: 'idle', slides: [] },
      TASK_ID,
    ),
  ).toBeNull()
  expect(
    parseVisualSlidesPayload(
      { protocol: 'visual-slides/1', task_id: TASK_ID, status: 'ready', slides: [] },
      TASK_ID,
    ),
  ).toBeNull()

  const parsed = parseVisualSlidesPayload(
    {
      protocol: 'visual-slides/1',
      task_id: TASK_ID,
      status: 'ready',
      slides: [
        {
          index: 2,
          id: 'slide-2',
          title: '核心结论',
          caption: '第二张图解',
          png_filename: 'slide_2.png',
          image_url: `/api/task/${TASK_ID}/artifacts/visuals/slide_2.png`,
          width: 3200,
          height: 1800,
          png_sha256: 'abcdef0123456789abcdef0123456789',
        },
        {
          index: 1,
          id: 'bad-path',
          title: '非法路径',
          png_filename: '../secret.png',
          image_url: `/api/task/${TASK_ID}/artifacts/visuals/../secret.png`,
        },
      ],
    },
    TASK_ID,
  )
  expect(parsed).not.toBeNull()
  expect(parsed!.slides).toHaveLength(1)
  expect(parsed!.slides[0].id).toBe('slide-2')
  expect(parsed!.slides[0].pngSha256).toBe('abcdef0123456789abcdef0123456789')
})

test('returns null without network calls when taskId is not a canonical UUID', async () => {
  let view!: Renderer.ReactTestRenderer
  await act(async () => {
    view = Renderer.create(<VisualSlidesPanel taskId="local-record-1" />)
  })
  expect(view.toJSON()).toBeNull()
  expect(readVisualSlides).not.toHaveBeenCalled()
  await act(async () => view.unmount())
})

test('hides silently when backend reports 404 for visual slides', async () => {
  jest.mocked(readVisualSlides).mockRejectedValueOnce(new ApiError('Not Found', 404))
  let view!: Renderer.ReactTestRenderer
  await act(async () => {
    view = Renderer.create(<VisualSlidesPanel taskId={TASK_ID} />)
  })
  expect(view.toJSON()).toBeNull()
  await act(async () => view.unmount())
})

test('idle state lets user trigger visual slide generation', async () => {
  jest.mocked(readVisualSlides).mockResolvedValueOnce({
    status: 'idle',
    errorCode: null,
    slides: [],
  })
  jest.mocked(triggerVisualSlides).mockResolvedValueOnce({
    status: 'generating',
    errorCode: null,
    slides: [],
  })
  let view!: Renderer.ReactTestRenderer
  await act(async () => {
    view = Renderer.create(<VisualSlidesPanel taskId={TASK_ID} isMeeting />)
  })
  const trigger = view.root.find(
    node => node.props.accessibilityLabel === '生成视觉幻灯片' && typeof node.props.onPress === 'function',
  )
  await act(async () => trigger.props.onPress())
  expect(triggerVisualSlides).toHaveBeenCalledWith(TASK_ID, false, 'owner-1', expect.any(Function))
  expect(JSON.stringify(view.toJSON())).toContain('正在提炼重点并渲染 16:9 图解卡片')
  await act(async () => view.unmount())
})

test('ready state renders slide carousel, opens fullscreen viewer, and confirms regeneration', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  jest.mocked(readVisualSlides).mockResolvedValueOnce({
    status: 'ready',
    errorCode: null,
    slides: [
      {
        index: 1,
        id: 'slide-1',
        title: '产品路线图',
        caption: 'Q4 关键里程碑',
        targetHeading: '路线图',
        pngFilename: 'slide_1.png',
        imageUrl: `/api/task/${TASK_ID}/artifacts/visuals/slide_1.png`,
        width: 3200,
        height: 1800,
        pngSha256: '1234567890abcdef',
      },
    ],
  })
  jest.mocked(triggerVisualSlides).mockResolvedValueOnce({
    status: 'queued',
    errorCode: null,
    slides: [],
  })

  let view!: Renderer.ReactTestRenderer
  await act(async () => {
    view = Renderer.create(<VisualSlidesPanel taskId={TASK_ID} isMeeting />)
  })

  expect(readVisualSlideAuthToken).toHaveBeenCalledWith('owner-1')
  const img = view.root.findByType(Image)
  expect(img.props.source.uri).toContain(`/api/task/${TASK_ID}/artifacts/visuals/slide_1.png?v=1234567890ab`)
  expect(img.props.source.headers.Authorization).toBe('Bearer jwt-token-123')

  const slideBtn = view.root.find(
    node =>
      node.props.accessibilityLabel === '查看第 1 张幻灯片：产品路线图' &&
      typeof node.props.onPress === 'function',
  )
  await act(async () => slideBtn.props.onPress())
  expect(view.root.findByType(Modal).props.visible).toBe(true)

  const closeBtn = view.root.find(
    node => node.props.accessibilityLabel === '关闭全屏预览' && typeof node.props.onPress === 'function',
  )
  await act(async () => closeBtn.props.onPress())
  expect(view.root.findByType(Modal).props.visible).toBe(false)

  const regenBtn = view.root.find(
    node =>
      node.props.accessibilityLabel === '重新生成视觉幻灯片' &&
      typeof node.props.onPress === 'function',
  )
  await act(async () => regenBtn.props.onPress())
  expect(alert).toHaveBeenCalledWith('重新生成视觉幻灯片？', expect.any(String), expect.any(Array))
  await act(async () => alert.mock.calls[0][2]?.find(b => b.text === '重新生成')?.onPress?.())
  expect(triggerVisualSlides).toHaveBeenCalledWith(TASK_ID, true, 'owner-1', expect.any(Function))

  await act(async () => view.unmount())
  alert.mockRestore()
})
