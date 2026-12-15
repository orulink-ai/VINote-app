import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Text } from './AppText'
import { colors, styles } from '../design-system/theme'
import { readAccountId } from '../lib/storage'
import { identityEpoch, subscribeIdentity } from '../lib/sessionIdentity'
import {
  CANONICAL_TASK_UUID_RE,
  mapVisualSlideErrorCode,
  readVisualSlideAuthToken,
  readVisualSlides,
  triggerVisualSlides,
  visualSlideErrorStatus,
  visualSlideImageSource,
  type ParsedVisualSlidesPayload,
} from '../lib/visualSlides'

const POLL_INTERVAL_MS = 3000
const MAX_POLL_ATTEMPTS = 60

export function VisualSlidesPanel({
  taskId,
  isMeeting = true,
}: {
  taskId?: string | null
  isMeeting?: boolean
}) {
  const validTaskId = !!taskId && CANONICAL_TASK_UUID_RE.test(taskId) ? taskId : ''
  const { width } = useWindowDimensions()
  const [payload, setPayload] = useState<ParsedVisualSlidesPayload | null>(null)
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState('')
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({})
  const requestSeq = useRef(0)
  const pollCount = useRef(0)

  const load = async (silent = false) => {
    if (!validTaskId) return
    const seq = ++requestSeq.current
    const epoch = identityEpoch()
    if (!silent) {
      setLoading(true)
      setError('')
    }
    try {
      const owner = await readAccountId()
      if (!owner || seq !== requestSeq.current || epoch !== identityEpoch()) return
      const guard = () => {
        if (seq !== requestSeq.current || epoch !== identityEpoch()) {
          throw new Error('stale')
        }
      }
      const next = await readVisualSlides(validTaskId, owner, guard)
      if (seq !== requestSeq.current || epoch !== identityEpoch()) return
      if (!next) {
        setUnavailable(true)
        return
      }
      if (next.status === 'ready' && next.slides.length > 0) {
        const auth = await readVisualSlideAuthToken(owner)
        if (seq !== requestSeq.current || epoch !== identityEpoch()) return
        setToken(auth)
      }
      setUnavailable(false)
      setPayload(next)
      setError('')
    } catch (cause) {
      if (seq !== requestSeq.current || epoch !== identityEpoch()) return
      const status = visualSlideErrorStatus(cause)
      if (status === 404 || status === 409 || status === 410 || status === 503) {
        setUnavailable(true)
        return
      }
      if (!silent) {
        setError((cause as Error).message || '无法读取视觉幻灯片状态')
      }
    } finally {
      if (!silent && seq === requestSeq.current && epoch === identityEpoch()) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    requestSeq.current += 1
    pollCount.current = 0
    setPayload(null)
    setToken('')
    setUnavailable(false)
    setError('')
    setViewerIndex(null)
    setFailedImages({})
    if (!validTaskId) return
    void load(false)
    return () => {
      requestSeq.current += 1
    }
  }, [validTaskId])

  useEffect(
    () =>
      subscribeIdentity(() => {
        requestSeq.current += 1
        setPayload(null)
        setToken('')
        setUnavailable(true)
        setViewerIndex(null)
      }),
    [],
  )

  const isRunning = payload?.status === 'queued' || payload?.status === 'generating'

  useEffect(() => {
    if (!validTaskId || !isRunning || unavailable) return
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return
      pollCount.current += 1
      if (pollCount.current > MAX_POLL_ATTEMPTS) return
      void load(true)
    }, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [validTaskId, isRunning, unavailable])

  const generate = async (force: boolean) => {
    if (!validTaskId || submitting) return
    const seq = ++requestSeq.current
    const epoch = identityEpoch()
    pollCount.current = 0
    setSubmitting(true)
    setError('')
    setFailedImages({})
    try {
      const owner = await readAccountId()
      if (!owner || seq !== requestSeq.current || epoch !== identityEpoch()) return
      const guard = () => {
        if (seq !== requestSeq.current || epoch !== identityEpoch()) {
          throw new Error('stale')
        }
      }
      const next = await triggerVisualSlides(validTaskId, force, owner, guard)
      if (seq !== requestSeq.current || epoch !== identityEpoch()) return
      if (!next) {
        setError('未能启动视觉幻灯片生成，请稍后重试。')
        return
      }
      if (next.status === 'ready' && next.slides.length > 0) {
        const auth = await readVisualSlideAuthToken(owner)
        if (seq !== requestSeq.current || epoch !== identityEpoch()) return
        setToken(auth)
      }
      setPayload(next)
    } catch (cause) {
      if (seq !== requestSeq.current || epoch !== identityEpoch()) return
      setError((cause as Error).message || '启动视觉幻灯片生成失败，请重试。')
    } finally {
      if (seq === requestSeq.current && epoch === identityEpoch()) {
        setSubmitting(false)
      }
    }
  }

  const confirmRegenerate = () => {
    Alert.alert('重新生成视觉幻灯片？', '将根据当前正文重新提炼并替换现有图解卡片。', [
      { text: '取消', style: 'cancel' },
      { text: '重新生成', onPress: () => void generate(true) },
    ])
  }

  if (!validTaskId || unavailable) return null
  if (loading && !payload) return null
  if (!payload && !error) return null

  const slides = payload?.slides || []
  const cardWidth = Math.min(Math.max(width - 64, 240), 312)
  const activeSlide =
    viewerIndex !== null && viewerIndex >= 0 && viewerIndex < slides.length
      ? slides[viewerIndex]
      : null

  return (
    <View style={[styles.card, { padding: 14, gap: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          <Text style={styles.noteTitle}>视觉幻灯片</Text>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 999,
              backgroundColor: payload?.status === 'ready' ? colors.primarySoft : colors.canvas,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '600',
                color: payload?.status === 'ready' ? colors.primary : colors.muted,
              }}
            >
              {payload?.status === 'ready'
                ? `${slides.length} 张图解`
                : isRunning
                  ? '生成中'
                  : '图文纪要'}
            </Text>
          </View>
        </View>
        {payload?.status === 'ready' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="重新生成视觉幻灯片"
            disabled={submitting}
            onPress={confirmRegenerate}
            style={{
              minHeight: 32,
              paddingHorizontal: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.canvas,
              justifyContent: 'center',
              opacity: submitting ? 0.5 : 1,
            }}
          >
            <Text style={[styles.subtitle, { fontSize: 12, color: colors.ink }]}>重新生成</Text>
          </Pressable>
        ) : null}
      </View>

      {isRunning ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 12,
            borderRadius: 12,
            backgroundColor: colors.primarySoft,
          }}
        >
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.subtitle, { flex: 1, color: colors.ink }]}>
            正在提炼重点并渲染 16:9 图解卡片，可先阅读下方{isMeeting ? '会议纪要' : '笔记正文'}…
          </Text>
        </View>
      ) : payload?.status === 'ready' && slides.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingVertical: 2 }}
        >
          {slides.map((slide, index) => (
            <Pressable
              key={slide.id}
              accessibilityRole="button"
              accessibilityLabel={`查看第 ${index + 1} 张幻灯片：${slide.title}`}
              onPress={() => setViewerIndex(index)}
              style={{
                width: cardWidth,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.line,
                backgroundColor: colors.canvas,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: '100%',
                  aspectRatio: 16 / 9,
                  backgroundColor: '#0F172A',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {failedImages[slide.id] ? (
                  <Text style={{ color: '#CBD5E1', fontSize: 12 }}>图解加载失败，点击全屏重试</Text>
                ) : (
                  <Image
                    source={visualSlideImageSource(slide, token)}
                    resizeMode="cover"
                    style={{ width: '100%', height: '100%' }}
                    onError={() =>
                      setFailedImages(current => ({ ...current, [slide.id]: true }))
                    }
                  />
                )}
              </View>
              <View style={{ padding: 10, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>
                    {String(index + 1).padStart(2, '0')}
                  </Text>
                  <Text style={[styles.noteBody, { flex: 1, fontWeight: '600', fontSize: 13 }]} numberOfLines={1}>
                    {slide.title}
                  </Text>
                </View>
                <Text style={[styles.subtitle, { fontSize: 12 }]} numberOfLines={2}>
                  {slide.caption}
                </Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={styles.subtitle}>
            {payload?.status === 'failed'
              ? mapVisualSlideErrorCode(payload.errorCode)
              : `一键将${isMeeting ? '本次会议纪要' : '这份笔记'}提炼为 16:9 重点图解卡片，支持全屏查看大图。`}
          </Text>
          {!!error && (
            <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 13 }}>
              {error}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={payload?.status === 'failed' ? '重试生成视觉幻灯片' : '生成视觉幻灯片'}
            disabled={submitting}
            onPress={() => void generate(payload?.status === 'failed')}
            style={{
              alignSelf: 'flex-start',
              minHeight: 38,
              paddingHorizontal: 14,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: colors.primary,
              backgroundColor: colors.primarySoft,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              opacity: submitting ? 0.6 : 1,
            }}
          >
            {submitting ? <ActivityIndicator size="small" color={colors.primary} /> : null}
            <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
              {submitting
                ? '正在提交…'
                : payload?.status === 'failed'
                  ? '重试生成视觉幻灯片'
                  : '生成视觉幻灯片'}
            </Text>
          </Pressable>
        </View>
      )}

      {payload?.status === 'ready' && !!error ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 13 }}>
          {error}
        </Text>
      ) : null}

      <Modal
        visible={activeSlide !== null}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setViewerIndex(null)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#0B1120' }}>
          {activeSlide && viewerIndex !== null ? (
            <View style={{ flex: 1, justifyContent: 'space-between', padding: 16, gap: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: '#E2E8F0', fontSize: 14, fontWeight: '600' }}>
                  {viewerIndex + 1} / {slides.length}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="关闭全屏预览"
                  onPress={() => setViewerIndex(null)}
                  style={{
                    minHeight: 36,
                    paddingHorizontal: 14,
                    borderRadius: 10,
                    backgroundColor: '#1E293B',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ color: '#F8FAFC', fontSize: 13, fontWeight: '600' }}>关闭</Text>
                </Pressable>
              </View>

              <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
                <View
                  style={{
                    width: '100%',
                    aspectRatio: activeSlide.width / Math.max(1, activeSlide.height),
                    backgroundColor: '#0F172A',
                    borderRadius: 12,
                    overflow: 'hidden',
                  }}
                >
                  <Image
                    source={visualSlideImageSource(activeSlide, token)}
                    resizeMode="contain"
                    style={{ width: '100%', height: '100%' }}
                  />
                </View>
                <View style={{ gap: 6 }}>
                  <Text style={{ color: '#F8FAFC', fontSize: 16, fontWeight: '700' }}>
                    {activeSlide.title}
                  </Text>
                  <Text style={{ color: '#CBD5E1', fontSize: 13, lineHeight: 20 }}>
                    {activeSlide.caption}
                  </Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="上一张幻灯片"
                  disabled={viewerIndex <= 0}
                  onPress={() => setViewerIndex(Math.max(0, viewerIndex - 1))}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 12,
                    backgroundColor: '#1E293B',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: viewerIndex <= 0 ? 0.35 : 1,
                  }}
                >
                  <Text style={{ color: '#F8FAFC', fontSize: 14, fontWeight: '600' }}>上一张</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="下一张幻灯片"
                  disabled={viewerIndex >= slides.length - 1}
                  onPress={() => setViewerIndex(Math.min(slides.length - 1, viewerIndex + 1))}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 12,
                    backgroundColor: colors.primary,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: viewerIndex >= slides.length - 1 ? 0.35 : 1,
                  }}
                >
                  <Text style={{ color: colors.onPrimary, fontSize: 14, fontWeight: '600' }}>下一张</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </SafeAreaView>
      </Modal>
    </View>
  )
}
