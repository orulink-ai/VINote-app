import { Text } from '../components/AppText'
import React, { useEffect, useRef, useState } from 'react'
import { Alert, Animated, BackHandler, Pressable, TextInput, View } from 'react-native'
import { PrimaryButton } from '../components/PrimaryButton'
import { colors, fontFamily } from '../design-system/theme'
import { useReducedMotion } from '../design-system/motion'
import {
  listenRecording,
  startRecording,
  stopRecording,
  pauseRecording,
  resumeRecording,
  isRecordingActive,
} from '../features/recording/recordingService'
import {
  LocalRecording,
  saveRecording,
  createRecordingDraft,
  finalizeRecording,
} from '../features/recording/recordingLibrary'
import { recordingElapsedSeconds } from '../features/recording/recordingTimer'

export type RecordingPhase = 'idle' | 'preparing' | 'cancelling' | 'recording' | 'unconfirmed' | 'paused' | 'pausing' | 'resuming' | 'saving' | 'save-failed'
export type RecordingCaptureState = { active: boolean; paused: boolean; seconds: number; unsaved: boolean; status?: RecordingPhase }

// Bell-curved waveform matching the HTML prototype's iconic Apple Voice Memos red wave
const WAVE_BELL = [18, 22, 26, 20, 28, 34, 42, 54, 68, 80, 92, 96, 94, 86, 76, 62, 50, 38, 30, 24, 28, 22, 18, 16]

function LiveRedWave({ active }: { active: boolean }) {
  const reduced = useReducedMotion()
  const pulse = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!active || reduced) {
      pulse.stopAnimation()
      pulse.setValue(0)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 480, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 480, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [active, reduced, pulse])

  return (
    <View
      style={{
        height: 66,
        borderRadius: 14,
        backgroundColor: colors.canvasSoft,
        paddingHorizontal: 18,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
      }}
    >
      {WAVE_BELL.map((pct, index) => {
        const scaleY = active && !reduced
          ? pulse.interpolate({
              inputRange: [0, 1],
              outputRange: index % 2 === 0 ? [0.42, 1.0] : [1.0, 0.45],
            })
          : 1
        return (
          <Animated.View
            key={index}
            style={{
              width: 3.5,
              height: active ? `${pct}%` : `${Math.max(16, Math.round(pct * 0.35))}%`,
              borderRadius: 3,
              backgroundColor: active ? colors.danger : colors.subtle,
              opacity: active ? 0.92 : 0.35,
              transform: [{ scaleY }],
            }}
          />
        )
      })}
    </View>
  )
}

export function RecordScreen({
  onDone,
  onBack,
  visible = true,
  autoStart = false,
  onState,
}: {
  onDone: (recordingId?: string) => void
  onBack: () => void
  visible?: boolean
  autoStart?: boolean
  onState?: (state: RecordingCaptureState) => void
}) {
  const reduced = useReducedMotion()
  const slideY = useRef(new Animated.Value(60)).current
  const [title, setTitle] = useState('')
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [marks, setMarks] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [phase, setPhase] = useState('')
  const [operation, setOperation] = useState<RecordingPhase | null>(null)
  const [captureMessage, setCaptureMessage] = useState('')
  const [captureUnconfirmed, setCaptureUnconfirmed] = useState(false)
  const [pending, setPending] = useState<LocalRecording | null>(null)
  const pendingRecord = useRef<LocalRecording | null>(null)
  const preparation = useRef<AbortController | null>(null)
  const autoStarted = useRef(false)
  const retainPending = (value: LocalRecording | null) => { pendingRecord.current = value; setPending(value) }
  const lock = useRef(false)
  const draft = useRef<LocalRecording | null>(null)
  const recordingStartedAt = useRef<number | null>(null)
  const accumulatedMs = useRef(0)
  const elapsedNow = () => Math.floor((accumulatedMs.current + (recordingStartedAt.current === null ? 0 : Math.max(0, Date.now() - recordingStartedAt.current))) / 1000)
  const status = operation || (pending ? 'save-failed' : recording ? captureUnconfirmed ? 'unconfirmed' : paused ? 'paused' : 'recording' : 'idle')

  useEffect(() => {
    if (!visible) return
    if (reduced) { slideY.setValue(0); return }
    slideY.setValue(60)
    const anim = Animated.spring(slideY, { toValue: 0, stiffness: 380, damping: 32, useNativeDriver: true })
    anim.start()
    return () => anim.stop()
  }, [visible, reduced, slideY])

  useEffect(() => { onState?.({ active: recording, paused, seconds, unsaved: !!pending || busy, status }) }, [recording, paused, seconds, pending, busy, status, onState])
  useEffect(() => () => preparation.current?.abort(), [])

  useEffect(() => {
    if (!recording) return
    const updateElapsed = () => {
      if (recordingStartedAt.current === null) return
      setSeconds(previous =>
        recordingElapsedSeconds(
          recordingStartedAt.current! - accumulatedMs.current,
          Date.now(),
          previous,
        ),
      )
    }
    const stopListening = listenRecording(updateElapsed)
    const timer = setInterval(updateElapsed, 1000)
    updateElapsed()
    return () => {
      stopListening()
      clearInterval(timer)
    }
  }, [recording, paused])

  useEffect(() => {
    if (!visible) return
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy || pending)
        Alert.alert('当前录音尚未完成', '请先结束并保存录音。')
      else onBack()
      return true
    })
    return () => handler.remove()
  }, [recording, busy, pending, onBack, visible])

  const start = async () => {
    if (lock.current) return
    lock.current = true
    const attempt = new AbortController()
    preparation.current = attempt
    setBusy(true)
    setOperation('preparing')
    setCaptureMessage('')
    setCaptureUnconfirmed(false)
    setPhase('正在准备麦克风…')
    try {
      draft.current = await createRecordingDraft(title)
      await startRecording(draft.current.uri, attempt.signal)
      recordingStartedAt.current = Date.now()
      accumulatedMs.current = 0
      setMarks([])
      setPaused(false)
      setSeconds(0)
      setRecording(true)
    } catch (e) {
      recordingStartedAt.current = null
      if (e instanceof Error && e.name === 'RecordingReleaseError') {
        setCaptureUnconfirmed(true)
        setRecording(true)
        Alert.alert('取消准备未完成', e.message)
        return
      }
      if (draft.current)
        await saveRecording({
          ...draft.current,
          state: 'interrupted',
          error: attempt.signal.aborted ? '录音准备已取消，未完成录制' : '录音未能开始，请检查麦克风权限后重新开始',
        }).catch(() => {})
      if (attempt.signal.aborted) setCaptureMessage('准备已取消，设备已释放。')
      else Alert.alert('无法录音', e instanceof Error ? e.message : '请检查麦克风权限')
    } finally {
      lock.current = false
      setBusy(false)
      setOperation(null)
      if (preparation.current === attempt) preparation.current = null
    }
  }

  // 1-tap immediate recording matching the HTML prototype & Apple Voice Memos
  useEffect(() => {
    if (visible && autoStart && !autoStarted.current && !recording && !busy && !pending) {
      autoStarted.current = true
      void start()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, autoStart])

  const finish = async () => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setOperation('saving')
    setPhase('正在保存录音…')
    try {
      const elapsed = elapsedNow()
      const recovery = pendingRecord.current
      if (!recovery) {
        if (!draft.current) throw new Error('未找到录音草稿')
        try {
          await stopRecording()
        } catch {
          if (isRecordingActive()) {
            setCaptureUnconfirmed(true)
            Alert.alert('结束录音未完成', '尚未确认麦克风已停止，请再次点击结束并保存。')
            return
          }
          const interrupted = {
            ...draft.current,
            duration: elapsed,
            state: 'interrupted' as const,
            error: '录音异常结束，请播放检查后再生成纪要',
          }
          retainPending(interrupted)
          recordingStartedAt.current = null
          setRecording(false)
          await saveRecording(interrupted)
          retainPending(null)
          Alert.alert('录音中断', '已保留录音记录和可用文件，请到会议列表检查。', [{ text: '知道了', onPress: () => onDone() }])
          return
        }
      }
      setRecording(false)
      setCaptureUnconfirmed(false)
      recordingStartedAt.current = null
      const record = recovery || {
        ...draft.current!,
        duration: elapsed,
        bookmarks: marks.map(sec => ({ seconds: sec, label: '会议标记' })),
        title: title.trim() || draft.current!.title,
        titleSource: title.trim() ? ('manual' as const) : draft.current!.titleSource,
      }
      retainPending(record)
      const saved = await finalizeRecording(record)
      retainPending(null)
      onDone(saved.id)
    } catch (e) {
      Alert.alert('原录音保存未完成', e instanceof Error ? e.message : '请重试', [
        { text: '重试保存原录音', onPress: () => void finish() },
        { text: '保留文件并返回', onPress: () => onDone() },
      ])
    } finally {
      lock.current = false
      setBusy(false)
      setOperation(null)
    }
  }

  const togglePause = async () => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setOperation(paused ? 'resuming' : 'pausing')
    setPhase(paused ? '正在继续…' : '正在暂停…')
    try {
      if (paused) {
        await resumeRecording()
        recordingStartedAt.current = Date.now()
        setPaused(false)
      } else {
        await pauseRecording()
        if (recordingStartedAt.current !== null) accumulatedMs.current += Math.max(0, Date.now() - recordingStartedAt.current)
        recordingStartedAt.current = null
        setSeconds(elapsedNow())
        setPaused(true)
      }
    } catch (cause) { Alert.alert('操作未完成', cause instanceof Error ? cause.message : '请重试') }
    finally { lock.current = false; setBusy(false); setOperation(null) }
  }

  const activelyCapturing = recording && !paused && !captureUnconfirmed

  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.42)', justifyContent: 'flex-end' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="收起录音面板"
        style={{ flex: 1 }}
        onPress={() => { if (!busy && !pending) onBack() }}
      />
      <Animated.View
        style={{
          backgroundColor: colors.card,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 24,
          gap: 14,
          transform: [{ translateY: slideY }],
        }}
      >
        {/* Top Handle */}
        <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.line, alignSelf: 'center' }} />

        {/* Drawer Header: ● 正在录制会议  |  暂停  收起 */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: activelyCapturing ? colors.danger : colors.subtle }} />
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.ink }}>
              {busy ? phase : recording ? paused ? '录音已暂停' : '正在录制会议' : pending ? '保存录音' : '准备录制'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            {recording && !captureUnconfirmed && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void togglePause()}>
                <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.primary }}>{paused ? '继续' : '暂停'}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" disabled={busy || !!pending} onPress={onBack}>
              <Text style={{ fontSize: 14, color: colors.muted }}>收起</Text>
            </Pressable>
          </View>
        </View>

        {/* Big Centered Tabular Timer */}
        <Text
          style={{
            fontSize: 38,
            lineHeight: 44,
            fontWeight: '600',
            textAlign: 'center',
            color: colors.ink,
            fontFamily,
            fontVariant: ['tabular-nums'],
            letterSpacing: -1,
          }}
        >
          {String(Math.floor(seconds / 60)).padStart(2, '0')}:
          {String(seconds % 60).padStart(2, '0')}
        </Text>

        {/* Live Red Bell-Curve Waveform */}
        <LiveRedWave active={activelyCapturing} />

        {/* Optional compact title input */}
        <TextInput
          value={title}
          onChangeText={setTitle}
          editable={!busy && !pending}
          maxLength={120}
          placeholder="会议名称（可选，如：产品周会）"
          placeholderTextColor={colors.subtle}
          style={{
            height: 38,
            borderRadius: 10,
            backgroundColor: colors.canvasSoft,
            paddingHorizontal: 12,
            color: colors.ink,
            fontFamily,
            fontSize: 13,
          }}
        />

        {/* Live Bookmark Chips */}
        {!!marks.length && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {marks.map(second => (
              <View key={second} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.primarySoft }}>
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.primary, fontVariant: ['tabular-nums'] }}>
                  ⚑ 重点 {Math.floor(second / 60)}:{String(second % 60).padStart(2, '0')}
                </Text>
              </View>
            ))}
          </View>
        )}

        {!!captureMessage && <Text style={{ fontSize: 12.5, color: colors.muted, textAlign: 'center' }}>{captureMessage}</Text>}

        {/* Bottom 2-Button Action Row (1:1 with HTML prototype) */}
        {pending ? (
          <PrimaryButton title="重试保存录音" loading={busy} disabled={busy} onPress={finish} />
        ) : recording ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="标记重点"
              disabled={busy || paused || captureUnconfirmed}
              onPress={() => setMarks(current => [...new Set([...current, elapsedNow()])])}
              style={({ pressed }) => ({
                flex: 1,
                height: 44,
                borderRadius: 12,
                backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: busy || paused || captureUnconfirmed ? 0.45 : 1,
              })}
            >
              <Text style={{ fontSize: 14, fontWeight: '600', color: colors.ink }}>⚑ 标记重点</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="结束并保存"
              disabled={busy}
              onPress={() => void finish()}
              style={({ pressed }) => ({
                flex: 1.25,
                height: 44,
                borderRadius: 12,
                backgroundColor: colors.danger,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: busy ? 0.55 : pressed ? 0.88 : 1,
              })}
            >
              <Text style={{ fontSize: 14.5, fontWeight: '600', color: '#FFFFFF' }}>结束并保存</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="开始录制"
            disabled={busy}
            onPress={() => void start()}
            style={({ pressed }) => ({
              height: 44,
              borderRadius: 12,
              backgroundColor: colors.danger,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: busy ? 0.55 : pressed ? 0.88 : 1,
            })}
          >
            <Text style={{ fontSize: 14.5, fontWeight: '600', color: '#FFFFFF' }}>{busy ? phase : '开始录制'}</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  )
}
