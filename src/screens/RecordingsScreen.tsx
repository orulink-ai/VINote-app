import { recordingASRBlocked, RECORDING_ASR_BLOCKED } from '../lib/recordingASRSafety'
import { isRecordingActive } from '../features/recording/recordingService'
import { Text } from '../components/AppText'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Animated,
  AppState,
  BackHandler,
  FlatList,
  Pressable,
  TextInput,
  View,
} from 'react-native'
import Sound from 'react-native-nitro-sound'
import { colors, fontFamily, styles } from '../design-system/theme'
import { PrimaryButton } from '../components/PrimaryButton'
import { Field } from '../components/Field'
import { sourceRecoveryCopy } from '../lib/sourceRecoveryCopy'
import { RenameDialog } from '../components/RenameDialog'
import { CloudModelPicker } from '../components/CloudModelPicker'
import { WorkspaceIcon } from '../components/WorkspaceIcon'
import { ScreenHeader } from '../components/ScreenHeader'
import { BottomActionSheet } from '../components/BottomActionSheet'
import {
  deleteRecording,
  exportRecording,
  listRecordings,
  LocalRecording,
  renameRecording,
  importRecording,
} from '../features/recording/recordingLibrary'
import { listNotes } from '../lib/notes'
import type { Note } from '../types/api'
import { generateRecording } from '../features/recording/generateRecording'
import { restartMissingMeetingJob } from '../features/recording/restartMissingMeetingJob'
import { readAccountId } from '../lib/storage'
import { identityEpoch, SessionScopeChangedError } from '../lib/sessionIdentity'
import { useRecordingProgress } from '../features/recording/useRecordingProgress'
import { displayRecordingTitle, meetingDisplayName, recordingDisplayName } from '../features/recording/recordingTitle'
import type { MeetingSummaryDepth } from '../lib/meetingSummary'
import { useReducedMotion } from '../design-system/motion'

const DEPTH_OPTIONS: { id: MeetingSummaryDepth; label: string; desc: string }[] = [
  { id: 'brief', label: '速览', desc: '30 秒快速掌握核心结论、决定与关键风险' },
  { id: 'concise', label: '标准', desc: '按实际议题清晰展开，兼顾背景与结论（推荐）' },
  { id: 'detailed', label: '详尽', desc: '完整保留方案对比、关键数字与推导依据' },
  { id: 'actions', label: '行动', desc: '聚焦可执行待办、负责人、时间节点与阻塞项' },
]

const QUICK_FOCUS_CHIPS = [
  { label: '+ 数字与排期', value: '重点提取关键数字、预算与时间节点' },
  { label: '+ 结论与待办', value: '只看已拍板决定、负责人与明确待办' },
  { label: '+ 争议与风险', value: '重点保留各方不同意见与未闭环风险' },
]

function SummaryDepthSegmented({
  value,
  onChange,
  disabled,
}: {
  value: MeetingSummaryDepth
  onChange: (next: MeetingSummaryDepth) => void
  disabled?: boolean
}) {
  const reduced = useReducedMotion()
  const [trackWidth, setTrackWidth] = useState(0)
  const index = Math.max(0, DEPTH_OPTIONS.findIndex(item => item.id === value))
  const slideX = useRef(new Animated.Value(0)).current
  const segmentWidth = trackWidth > 6 ? (trackWidth - 6) / DEPTH_OPTIONS.length : 0

  useEffect(() => {
    if (!segmentWidth) return
    const target = index * segmentWidth
    if (reduced) {
      slideX.setValue(target)
      return
    }
    const anim = Animated.spring(slideX, {
      toValue: target,
      stiffness: 440,
      damping: 32,
      useNativeDriver: true,
    })
    anim.start()
    return () => anim.stop()
  }, [index, segmentWidth, reduced, slideX])

  const activeOption = DEPTH_OPTIONS[index] || DEPTH_OPTIONS[1]

  return (
    <View style={{ gap: 7 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>总结方式</Text>
      <View
        onLayout={e => setTrackWidth(e.nativeEvent.layout.width)}
        style={{
          height: 38,
          borderRadius: 10,
          padding: 3,
          backgroundColor: colors.canvasSoft,
          flexDirection: 'row',
          alignItems: 'center',
          position: 'relative',
        }}
      >
        {segmentWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 3,
              bottom: 3,
              left: 3,
              width: segmentWidth,
              borderRadius: 8,
              backgroundColor: colors.card,
              shadowColor: '#000000',
              shadowOpacity: colors.isDark ? 0.25 : 0.08,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 1 },
              elevation: 2,
              transform: [{ translateX: slideX }],
            }}
          />
        )}
        {DEPTH_OPTIONS.map(option => {
          const active = option.id === value
          return (
            <Pressable
              key={option.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              disabled={disabled}
              onPress={() => onChange(option.id)}
              style={{ flex: 1, height: 32, alignItems: 'center', justifyContent: 'center', zIndex: 1 }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontFamily,
                  fontWeight: active ? '600' : '500',
                  color: active ? colors.primary : colors.muted,
                }}
              >
                {option.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <Text style={{ fontSize: 12, color: colors.subtle, paddingHorizontal: 2 }}>{activeOption.desc}</Text>
    </View>
  )
}

function WaveformBadge({
  variant,
  playing,
  onPress,
}: {
  variant: 'ready' | 'error' | 'raw'
  playing: boolean
  onPress: () => void
}) {
  const bg = playing
    ? colors.primary
    : variant === 'error'
    ? colors.dangerSoft
    : variant === 'ready'
    ? colors.primarySoft
    : colors.canvasSoft
  const barColor = playing
    ? '#FFFFFF'
    : variant === 'error'
    ? colors.danger
    : variant === 'ready'
    ? colors.primary
    : colors.subtle
  const heights = playing ? [14, 20, 10, 17] : [9, 18, 13, 8]

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? '暂停试听' : '快速试听原声'}
      onPress={event => {
        event.stopPropagation?.()
        onPress()
      }}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: bg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2.5,
        marginTop: 2,
        transform: [{ scale: pressed ? 0.91 : 1 }],
      })}
    >
      {heights.map((h, i) => (
        <View
          key={i}
          style={{
            width: 2.5,
            height: h,
            borderRadius: 2,
            backgroundColor: barColor,
          }}
        />
      ))}
    </Pressable>
  )
}

type MonthGroup = {
  monthKey: string
  monthLabel: string
  items: LocalRecording[]
}

export function RecordingsScreen({
  onBack,
  backLabel = '返回工作台',
  onOpenNote,
  initialGenerateId,
  initialImport = false,
  initialFocusId,
  home = false,
  onRecord,
  onFocusChange,
}: {
  onBack: () => void
  backLabel?: string
  onOpenNote: (id: string, recordingId?: string) => void
  initialGenerateId?: string | null
  initialImport?: boolean
  initialFocusId?: string | null
  home?: boolean
  onRecord?: () => void
  onFocusChange?: (focused: boolean) => void
}) {
  const activeProgress = useRecordingProgress()
  const [focusedId, setFocusedId] = useState(initialFocusId)
  useEffect(() => {
    onFocusChange?.(!!focusedId)
    return () => { onFocusChange?.(false) }
  }, [focusedId, onFocusChange])

  const focusContext = useRef({ id: focusedId, epoch: 0 })
  if (focusContext.current.id !== focusedId) focusContext.current = { id: focusedId, epoch: focusContext.current.epoch + 1 }
  const [exportFeedback, setExportFeedback] = useState<{ id: string; uri: string; view: number; message: string } | null>(null)
  useEffect(() => { setExportFeedback(null) }, [focusedId])
  const [renaming, setRenaming] = useState<LocalRecording | null>(null)
  const [items, setItems] = useState<LocalRecording[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [loading, setLoading] = useState(true)
  const [notesReading, setNotesReading] = useState(true)
  const [notesReady, setNotesReady] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'pending'>('all')
  const [playing, setPlaying] = useState<string | null>(null)
  const [position, setPosition] = useState(0)
  const playerRecord = useRef<string | null>(null)
  const [seekWidth, setSeekWidth] = useState(1)
  const [selected, setSelected] = useState<string | null>(initialGenerateId || null)
  const [modelsReady, setModelsReady] = useState(false)
  const [summaryDepth, setSummaryDepth] = useState<MeetingSummaryDepth>('concise')
  const [customFocus, setCustomFocus] = useState('')
  useEffect(() => {
    setSummaryDepth('concise')
    setCustomFocus('')
  }, [selected])
  const [working, setWorking] = useState<string | null>(null)
  const [workingKind, setWorkingKind] = useState<'generation' | 'page' | null>(null)
  const mounted = useRef(true)
  const scopeEpoch = useRef(identityEpoch())
  const uiCurrent = useCallback(() => mounted.current && identityEpoch() === scopeEpoch.current, [])
  const [phase, setPhase] = useState('')
  const [importing, setImporting] = useState(false)
  const readEpoch = useRef(0)
  const listOffset = useRef(0)
  const listRef = useRef<FlatList<MonthGroup>>(null)
  const locked = useRef(false)
  const importTriggered = useRef(false)

  const load = useCallback(async () => {
    if (!uiCurrent()) return
    const run = ++readEpoch.current
    setLoading(true)
    setNotesReading(true)
    setError('')
    const current = () => uiCurrent() && readEpoch.current === run
    await Promise.allSettled([
      listRecordings().then(recordings => { if (current()) setItems(recordings) }).catch(() => {
        if (current()) setError(value => [value, '录音读取未完成，已读取的原录音仍可使用，请重试。'].filter(Boolean).join('\n'))
      }).finally(() => { if (current()) setLoading(false) }),
      listNotes().then(savedNotes => { if (current()) { setNotes(savedNotes); setNotesReady(true) } }).catch(() => {
        if (current()) { setNotesReady(false); setError(value => [value, '纪要状态暂未读取，原录音仍可播放和导出，请重试。'].filter(Boolean).join('\n')) }
      }).finally(() => { if (current()) setNotesReading(false) }),
    ])
  }, [uiCurrent])

  useEffect(() => {
    mounted.current = true
    void load()
    return () => {
      mounted.current = false
      playerRecord.current = null
      readEpoch.current++
      void Sound.stopPlayer().catch(() => {})
      Sound.removePlayBackListener()
      Sound.removePlaybackEndListener()
    }
  }, [load])

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void load()
    })
    return () => subscription.remove()
  }, [load])

  useEffect(() => {
    if (!items.some(item => item.generation?.status === 'pending')) return
    let active = true
    let reading = false
    const timer = setInterval(() => {
      if (!active || !uiCurrent() || reading) return
      reading = true
      const run = readEpoch.current
      Promise.all([listRecordings(), listNotes()])
        .then(([recordings, savedNotes]) => {
          if (!active || !uiCurrent() || run !== readEpoch.current) return
          setItems(recordings)
          setNotes(savedNotes)
        })
        .catch(() => {})
        .finally(() => { reading = false })
    }, 5000)
    return () => { active = false; clearInterval(timer) }
  }, [items, uiCurrent])

  const goBack = useCallback(() => {
    if (!uiCurrent()) return
    if (focusedId && !initialFocusId) {
      setFocusedId(null)
      setPlaying(null)
      playerRecord.current = null
      void Sound.stopPlayer().catch(() => {})
      requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: listOffset.current, animated: false }))
    } else onBack()
  }, [focusedId, initialFocusId, onBack, uiCurrent])

  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (importing || (working && workingKind !== 'generation' && (!focusedId || initialFocusId)))
        Alert.alert('正在处理', '原音频已保留，请等待当前处理结束。')
      else goBack()
      return true
    })
    return () => handler.remove()
  }, [working, workingKind, importing, focusedId, initialFocusId, goBack])

  const friendlyError = (raw?: string) => {
    if (!raw) return ''
    if (/https?:\/\/|EOF|Codex:|502|503|timeout|network/i.test(raw)) {
      return '当前所选模型服务暂时不可用，原录音与已识别文字均已保留，切换其他可用模型即可继续生成。'
    }
    return sourceRecoveryCopy(raw)
  }

  const action = async (
    record: LocalRecording,
    operation: () => Promise<unknown>,
    kind: 'generation' | 'page' = 'page',
  ) => {
    if (!uiCurrent() || locked.current) return
    const view = focusContext.current.epoch
    const current = () => uiCurrent() && focusContext.current.epoch === view
    locked.current = true
    setWorking(record.id)
    setWorkingKind(kind)
    try {
      await operation()
    } catch (e) {
      if (current()) Alert.alert('操作未完成', friendlyError(e instanceof Error ? e.message : '请重试'))
    } finally {
      locked.current = false
      if (uiCurrent()) {
        setWorking(null)
        setWorkingKind(null)
        setPhase('')
        await load()
      }
    }
  }

  const startImport = useCallback(() => {
    if (!uiCurrent() || locked.current) return
    locked.current = true
    setImporting(true)
    void (async () => {
      try {
        const record = await importRecording()
        if (record && uiCurrent()) {
          setItems(current => [record, ...current.filter(item => item.id !== record.id)])
          setFocusedId(record.id)
        }
      } catch (e) {
        if (uiCurrent()) Alert.alert('导入失败', e instanceof Error ? e.message : '请重新选择音频')
      } finally {
        locked.current = false
        if (uiCurrent()) { setImporting(false); await load() }
      }
    })()
  }, [load, uiCurrent])

  useEffect(() => {
    if (initialImport && !importTriggered.current) {
      importTriggered.current = true
      startImport()
    }
  }, [initialImport, startImport])

  const play = async (record: LocalRecording, seconds?: number) => {
    if (isRecordingActive()) throw new Error('请先结束当前录音，再播放原声')
    if (playing === record.id && seconds === undefined) {
      await Sound.pausePlayer()
      setPlaying(null)
      return
    }
    if (playerRecord.current !== record.id) {
      await Sound.stopPlayer()
      Sound.removePlayBackListener()
      Sound.removePlaybackEndListener()
      playerRecord.current = null
      setPosition(0)
      await Sound.startPlayer(record.uri)
      playerRecord.current = record.id
      Sound.addPlayBackListener(event => setPosition(Math.floor(event.currentPosition / 1000)))
      Sound.addPlaybackEndListener(() => {
        playerRecord.current = null
        setPlaying(null)
        setPosition(0)
        void Sound.stopPlayer().catch(() => {})
      })
    } else if (playing !== record.id) {
      await Sound.resumePlayer()
    }
    if (seconds !== undefined) await Sound.seekToPlayer(Math.max(0, Math.min(record.duration, seconds)) * 1000)
    setPlaying(record.id)
  }

  const quickPlay = (record: LocalRecording) => {
    void play(record).catch(e => {
      if (uiCurrent()) Alert.alert('无法试听', e instanceof Error ? e.message : '请稍后重试')
    })
  }

  const selectedRecord = items.find(item => item.id === selected)
  const focusedRecord = focusedId ? items.find(item => item.id === focusedId) : undefined

  const readyCount = useMemo(
    () => items.filter(item => notes.some(note => note.task_id === item.id) && !item.error && item.generation?.status !== 'paused').length,
    [items, notes],
  )
  const pendingCount = useMemo(() => Math.max(0, items.length - readyCount), [items.length, readyCount])

  const filteredItems = useMemo(() => {
    let base = items
    if (home && statusFilter === 'ready') {
      base = base.filter(item => notes.some(note => note.task_id === item.id) && !item.error && item.generation?.status !== 'paused')
    } else if (home && statusFilter === 'pending') {
      base = base.filter(item => !notes.some(note => note.task_id === item.id) || !!item.error || item.generation?.status === 'paused')
    }
    if (!home || !query.trim()) return base
    const q = query.trim().toLowerCase()
    return base.filter(item =>
      `${recordingDisplayName(item)} ${item.title} ${notes
        .filter(note => note.task_id === item.id)
        .map(note => `${note.title} ${note.content || ''}`)
        .join(' ')}`
        .toLowerCase()
        .includes(q),
    )
  }, [home, items, notes, query, statusFilter])

  const monthGroups = useMemo<MonthGroup[]>(() => {
    const map = new Map<string, MonthGroup>()
    for (const item of filteredItems) {
      const d = new Date(item.createdAt)
      const valid = !Number.isNaN(d.getTime())
      const monthKey = valid ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'unknown'
      const monthLabel = valid ? `${d.getFullYear()}年${d.getMonth() + 1}月` : '更早'
      const existing = map.get(monthKey)
      if (existing) existing.items.push(item)
      else map.set(monthKey, { monthKey, monthLabel, items: [item] })
    }
    return Array.from(map.values())
  }, [filteredItems])

  const summarySnippet = (markdown?: string) => {
    if (!markdown) return ''
    return markdown
      .replace(/^#+\s.*$/gm, '')
      .replace(/[*_`>#-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
  }

  const formatRowDate = (value: string) => {
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return ''
    return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  const formatDurationShort = (sec?: number) => {
    if (!sec) return ''
    const m = Math.floor(sec / 60)
    const s = Math.floor(sec % 60)
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }

  const openMoreActions = (item: LocalRecording) => {
    Alert.alert(recordingDisplayName(item), undefined, [
      {
        text: '重命名',
        onPress: () => {
          if (!working && !activeProgress && !importing && item.generation?.status !== 'pending') setRenaming(item)
        },
      },
      {
        text: '导出原音频',
        onPress: () => {
          void action(item, async () => {
            const view = focusContext.current.epoch
            setExportFeedback(null)
            setPhase('正在导出…')
            const result = await exportRecording(item)
            if (uiCurrent() && focusContext.current.epoch === view && focusContext.current.id === item.id) {
              setExportFeedback({
                id: item.id,
                uri: item.uri,
                view,
                message: result === 'saved' ? '原音频已保存到所选位置。' : '已取消导出，原音频保留。',
              })
            }
          })
        },
      },
      {
        text: '删除会议',
        style: 'destructive',
        onPress: () => {
          if (working || activeProgress || importing || item.generation?.status === 'pending') return
          Alert.alert(
            '删除整个会议？',
            '原录音会永久删除，关联的会议纪要会移入回收站。此操作无法恢复原录音。',
            [
              { text: '取消', style: 'cancel' },
              {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                  setPhase('正在删除…')
                  void action(item, async () => {
                    if (playing === item.id) {
                      await Sound.stopPlayer()
                      setPlaying(null)
                    }
                    await deleteRecording(item)
                    if (uiCurrent()) goBack()
                  })
                },
              },
            ],
          )
        },
      },
      { text: '取消', style: 'cancel' },
    ])
  }

  const selectedHasTranscript = !!(
    selectedRecord?.meetingFilePrepared?.checkpoint.result ||
    (selectedRecord?.transcriptionCheckpoint && selectedRecord?.speakerCheckpoint)
  )
  const selectedHasFailure = !!(selectedRecord?.error || selectedRecord?.generation?.status === 'paused')

  const headerRight = home && !focusedId ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={importing ? '导入中' : '导入音频'}
      disabled={!!working || importing}
      onPress={startImport}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
        opacity: !!working || importing ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <WorkspaceIcon name="upload" color={colors.ink} />
    </Pressable>
  ) : focusedRecord ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="更多操作"
      disabled={!!working || importing}
      onPress={() => openMoreActions(focusedRecord)}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <View style={{ width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: colors.ink }} />
        <View style={{ width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: colors.ink }} />
        <View style={{ width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: colors.ink }} />
      </View>
    </Pressable>
  ) : undefined

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={focusedId ? '会议详情' : home ? '会议' : '录音库'}
        onBack={home && !focusedId ? undefined : goBack}
        backLabel={focusedId && !initialFocusId ? (home ? '返回会议' : '返回录音库') : backLabel}
        right={headerRight}
        disabled={importing || (!!working && workingKind !== 'generation' && (!focusedId || !!initialFocusId))}
      />

      {!focusedId ? (
        <>
          <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 9 }}>
            {home && (
              <>
                <Field
                  search
                  hideLabel
                  label="搜索会议"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="搜索会议标题、摘要或关键词"
                  style={{
                    backgroundColor: colors.canvasSoft,
                    borderWidth: 0,
                    borderRadius: 10,
                    minHeight: 36,
                    paddingVertical: 6,
                  }}
                />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {([
                    { id: 'all', label: `全部 ${items.length}` },
                    { id: 'ready', label: `已有纪要 ${readyCount}` },
                    { id: 'pending', label: `待处理 ${pendingCount}` },
                  ] as const).map(chip => {
                    const active = statusFilter === chip.id
                    return (
                      <Pressable
                        key={chip.id}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        onPress={() => setStatusFilter(chip.id)}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: active ? colors.primarySoft : colors.canvasSoft,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: active ? '600' : '500',
                            color: active ? colors.primary : colors.muted,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {chip.label}
                        </Text>
                      </Pressable>
                    )
                  })}
                </View>
              </>
            )}
            {!home && (
              <PrimaryButton
                secondary
                title={importing ? '正在导入音频…' : '导入音频'}
                disabled={!!working || importing}
                onPress={startImport}
              />
            )}
            {error ? (
              <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.dangerSoft, gap: 8 }}>
                <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 13 }}>{error}</Text>
                <PrimaryButton secondary title="重新加载" disabled={loading || !!working || importing} onPress={load} />
              </View>
            ) : null}
          </View>

          <FlatList
            ref={listRef}
            onScroll={event => { listOffset.current = event.nativeEvent.contentOffset.y }}
            scrollEventThrottle={100}
            data={monthGroups}
            refreshing={loading}
            onRefresh={load}
            keyExtractor={group => group.monthKey}
            contentContainerStyle={{ paddingBottom: 20 }}
            ListEmptyComponent={!error ? (
              <View style={{ margin: 20, paddingVertical: 40, paddingHorizontal: 24, borderRadius: 16, backgroundColor: colors.canvasSoft, alignItems: 'center', gap: 10 }}>
                <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <WorkspaceIcon name="record" color={colors.primary} />
                </View>
                <Text style={[styles.noteTitle, { fontSize: 16, textAlign: 'center' }]}>
                  {loading ? '正在读取录音…' : query.trim() || statusFilter !== 'all' ? '没有找到匹配的会议' : '还没有会议录音'}
                </Text>
                <Text style={[styles.subtitle, { textAlign: 'center' }]}>
                  {loading ? '正在读取此设备保存的原录音。' : query.trim() || statusFilter !== 'all' ? '试试清空筛选或搜索其他关键词。' : '点击底栏中间红色圆环即可开始录制，或右上角导入音频。'}
                </Text>
              </View>
            ) : undefined}
            ListFooterComponent={home && notesReady ? (() => {
              const standalone = notes.filter(
                note =>
                  (note.source_type || '').startsWith('meeting') &&
                  !items.some(item => item.id === note.task_id) &&
                  `${note.title} ${note.content || ''}`.toLowerCase().includes(query.trim().toLowerCase()),
              )
              if (standalone.length === 0) return undefined
              return (
                <View style={{ paddingTop: 10 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.subtle, paddingHorizontal: 20, paddingVertical: 8 }}>
                    云端同步的会议纪要
                  </Text>
                  {standalone.map((note, idx) => {
                    const savedAt = note.updated_at || note.created_at
                    const savedLabel = savedAt ? formatRowDate(savedAt) : ''
                    return (
                      <View key={note.id}>
                        {idx > 0 && <View style={{ height: 0.5, backgroundColor: colors.line, marginLeft: 72, marginRight: 20 }} />}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`打开未关联录音的纪要 ${note.title}`}
                          onPress={() => onOpenNote(note.id)}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'flex-start',
                            paddingHorizontal: 20,
                            paddingVertical: 13,
                            gap: 12,
                            backgroundColor: pressed ? colors.canvasSoft : 'transparent',
                          })}
                        >
                          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                            <WorkspaceIcon name="content" color={colors.primary} />
                          </View>
                          <View style={{ flex: 1, gap: 4 }}>
                            <Text numberOfLines={2} style={{ fontSize: 15.5, lineHeight: 21, fontWeight: '600', color: colors.ink }}>
                              {displayRecordingTitle(note.title)}
                            </Text>
                            <Text style={{ fontSize: 12, color: colors.subtle }}>
                              {[savedLabel, '云端纪要'].filter(Boolean).join(' · ')}
                            </Text>
                          </View>
                        </Pressable>
                      </View>
                    )
                  })}
                </View>
              )
            })() : undefined}
            renderItem={({ item: group }) => (
              <View>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.subtle, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 4 }}>
                  {group.monthLabel}
                </Text>
                {group.items.map((item, idx) => {
                  const linkedNotes = notes
                    .filter(note => note.task_id === item.id)
                    .sort((a, b) => (b.version || 1) - (a.version || 1))
                  const latestLinkedNote = linkedNotes[0]
                  const isProcessing = activeProgress?.recordId === item.id || working === item.id || item.generation?.status === 'pending'
                  const hasFailure = !!item.error || item.generation?.status === 'paused'
                  const hasTranscript = !!(item.meetingFilePrepared?.checkpoint.result || (item.transcriptionCheckpoint && item.speakerCheckpoint))
                  const metaLeft = [formatRowDate(item.createdAt), formatDurationShort(item.duration)].filter(Boolean).join(' · ')
                  const snippet = summarySnippet(latestLinkedNote?.content)
                  const variant: 'ready' | 'error' | 'raw' = hasFailure ? 'error' : latestLinkedNote ? 'ready' : 'raw'
                  const openPrimary = () => {
                    if (home && latestLinkedNote && !hasFailure && !isProcessing) {
                      onOpenNote(latestLinkedNote.id, item.id)
                    } else {
                      setFocusedId(item.id)
                    }
                  }

                  return (
                    <View key={item.id}>
                      {idx > 0 && <View style={{ height: 0.5, backgroundColor: colors.line, marginLeft: 72, marginRight: 20 }} />}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={home && latestLinkedNote ? `阅读纪要 ${displayRecordingTitle(latestLinkedNote.title)}` : `打开原录音${recordingDisplayName(item)}`}
                        disabled={importing}
                        onPress={openPrimary}
                        style={({ pressed }) => ({
                          flexDirection: 'row',
                          alignItems: 'flex-start',
                          paddingHorizontal: 20,
                          paddingVertical: 13,
                          gap: 12,
                          backgroundColor: pressed ? colors.canvasSoft : 'transparent',
                        })}
                      >
                        <WaveformBadge
                          variant={variant}
                          playing={playing === item.id}
                          onPress={() => quickPlay(item)}
                        />
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text numberOfLines={2} style={{ fontSize: 15.5, lineHeight: 21.5, fontWeight: '600', color: colors.ink }}>
                            {home ? meetingDisplayName(item, latestLinkedNote?.title) : recordingDisplayName(item)}
                          </Text>
                          {isProcessing ? (
                            <Text numberOfLines={1} style={{ fontSize: 13, color: colors.primary, fontWeight: '500' }}>
                              {activeProgress?.recordId === item.id ? activeProgress.text.split('\n')[0].replace(/^转写：/, '') : '正在整理会议纪要…'}
                            </Text>
                          ) : hasFailure ? (
                            <Text numberOfLines={1} style={{ fontSize: 13, color: colors.danger }}>
                              {hasTranscript ? '转写已完成，所选模型暂不可用 · 点此切换重试' : '上次处理未完成 · 点此切换模型重试'}
                            </Text>
                          ) : snippet ? (
                            <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18.5, color: colors.muted }}>
                              {snippet}
                            </Text>
                          ) : (
                            <Text numberOfLines={1} style={{ fontSize: 13, color: colors.subtle }}>
                              纯原声录音 · 点左侧波形可快速试听
                            </Text>
                          )}
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                            <Text style={{ fontSize: 12, color: colors.subtle, fontVariant: ['tabular-nums'] }}>
                              {metaLeft}
                            </Text>
                            {hasFailure ? (
                              <Pressable
                                onPress={event => { event.stopPropagation?.(); setModelsReady(false); setSelected(item.id) }}
                                style={{ paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 6, backgroundColor: colors.dangerSoft }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '600', color: colors.danger }}>换模型重试</Text>
                              </Pressable>
                            ) : latestLinkedNote ? (
                              <View style={{ paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 6, backgroundColor: colors.primarySoft }}>
                                <Text style={{ fontSize: 11, fontWeight: '600', color: colors.primary }}>AI 纪要</Text>
                              </View>
                            ) : !isProcessing && !notesReading && notesReady ? (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`为${recordingDisplayName(item)}生成会议纪要`}
                                disabled={!!working || !!activeProgress || importing}
                                onPress={event => {
                                  event.stopPropagation?.()
                                  setModelsReady(false)
                                  setSelected(item.id)
                                }}
                                style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.primary }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '600', color: '#FFFFFF' }}>生成纪要</Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      </Pressable>
                    </View>
                  )
                })}
              </View>
            )}
          />
        </>
      ) : focusedRecord ? (
        (() => {
          const item = focusedRecord
          const linkedNotes = notes
            .filter(note => note.task_id === item.id)
            .sort((a, b) => (b.version || 1) - (a.version || 1))
          const isProcessing = activeProgress?.recordId === item.id || working === item.id || item.generation?.status === 'pending'
          const hasFailure = !!item.error || item.generation?.status === 'paused'
          const hasSavedTranscript = !!(item.meetingFilePrepared?.checkpoint.result || (item.transcriptionCheckpoint && item.speakerCheckpoint))

          return (
            <FlatList
              data={[item]}
              keyExtractor={r => r.id}
              contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 40, gap: 16 }}
              renderItem={() => (
                <View style={{ gap: 16 }}>
                  <View style={{ gap: 5 }}>
                    <Text style={[styles.title, { fontSize: 21, lineHeight: 28 }]}>{recordingDisplayName(item)}</Text>
                    <Text style={{ fontSize: 12.5, color: colors.subtle, fontVariant: ['tabular-nums'] }}>
                      {item.source === 'import' ? '导入于 ' : '录制于 '}
                      {formatRowDate(item.createdAt) || '时间未记录'} · {Math.floor(item.duration / 60)}分{Math.floor(item.duration % 60)}秒
                    </Text>
                  </View>

                  {/* Integrated Waveform Audio Player Card */}
                  <View style={{ backgroundColor: colors.canvasSoft, borderRadius: 14, padding: 13, gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={playing === item.id ? '暂停播放录音' : '播放原声'}
                        disabled={!!working || importing}
                        onPress={() => { setPhase('正在打开音频…'); void action(item, () => play(item)) }}
                        style={({ pressed }) => ({
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: colors.primary,
                          opacity: !!working || importing ? 0.5 : 1,
                          transform: [{ scale: pressed ? 0.92 : 1 }],
                        })}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 12, marginLeft: playing === item.id ? 0 : 2 }}>
                          {playing === item.id ? 'Ⅱ' : '▶'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="adjustable"
                        accessibilityLabel="录音播放进度"
                        disabled={!item.duration || !!working || importing}
                        onLayout={event => setSeekWidth(Math.max(1, event.nativeEvent.layout.width))}
                        onPress={event => void action(item, () => play(item, Math.max(0, Math.min(item.duration, (event.nativeEvent.locationX / seekWidth) * item.duration))))}
                        style={{ flex: 1, height: 32, flexDirection: 'row', alignItems: 'center', gap: 2.5 }}
                      >
                        {[35,60,85,48,92,70,42,78,96,62,38,84,72,52,88,65,44,78,54,90,66,40,75,58].map((pct, i, arr) => {
                          const ratio = item.duration ? position / item.duration : 0
                          const activeBar = i / arr.length <= ratio
                          return (
                            <View
                              key={i}
                              style={{
                                flex: 1,
                                height: `${pct}%`,
                                borderRadius: 2,
                                backgroundColor: activeBar ? colors.primary : colors.isDark ? 'rgba(77,130,255,0.25)' : 'rgba(51,112,255,0.22)',
                              }}
                            />
                          )
                        })}
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 12, color: colors.subtle, fontVariant: ['tabular-nums'] }}>
                        {Math.floor(position / 60)}:{String(position % 60).padStart(2, '0')} / {Math.floor(item.duration / 60)}:{String(Math.floor(item.duration % 60)).padStart(2, '0')}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Pressable onPress={() => void action(item, () => play(item, Math.max(0, position - 15)))} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.card }}>
                          <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.muted }}>-15s</Text>
                        </Pressable>
                        <Pressable onPress={() => void action(item, () => play(item, Math.min(item.duration, position + 15)))} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.card }}>
                          <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.muted }}>+15s</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>

                  {/* Clean Meeting Minutes Section */}
                  <View style={[styles.card, { gap: 14 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '600', color: colors.ink }}>会议纪要</Text>
                      {hasSavedTranscript && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.successSoft }}>
                          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success }} />
                          <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.success }}>转写已就绪</Text>
                        </View>
                      )}
                    </View>

                    {isProcessing ? (
                      <View style={{ padding: 13, borderRadius: 12, backgroundColor: colors.primarySoft, gap: 4 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.primary }}>正在整理会议纪要…</Text>
                        <Text style={{ fontSize: 12.5, lineHeight: 18, color: colors.muted }}>
                          {activeProgress?.recordId === item.id ? activeProgress.text : (phase || '完成后会自动保存到纪要列表。')}
                        </Text>
                      </View>
                    ) : hasFailure ? (
                      <View style={{ padding: 13, borderRadius: 12, backgroundColor: colors.dangerSoft, gap: 5 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '600', color: colors.danger }}>上次生成未完成</Text>
                        <Text style={{ fontSize: 13, lineHeight: 19, color: colors.ink }}>
                          {friendlyError(item.error) || '处理已中断，可选择总结方式与可用模型后重试。'}
                        </Text>
                      </View>
                    ) : null}

                    {linkedNotes.length > 0 && (
                      <View style={{ borderRadius: 12, backgroundColor: colors.canvasSoft, overflow: 'hidden' }}>
                        {linkedNotes.map((note, idx) => (
                          <View key={note.id}>
                            {idx > 0 && <View style={{ height: 0.5, backgroundColor: colors.line, marginLeft: 14 }} />}
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`查看版本 ${note.version || 1}`}
                              disabled={!!working || importing}
                              onPress={() => onOpenNote(note.id, item.id)}
                              style={({ pressed }) => ({
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 10,
                                paddingHorizontal: 14,
                                paddingVertical: 13,
                                backgroundColor: pressed ? colors.surfaceHover : 'transparent',
                              })}
                            >
                              <WorkspaceIcon name="content" color={colors.primary} />
                              <View style={{ flex: 1, gap: 2 }}>
                                <Text numberOfLines={2} style={{ fontSize: 14.5, fontWeight: '600', color: colors.ink }}>
                                  {displayRecordingTitle(note.title)}
                                </Text>
                                {linkedNotes.length > 1 && (
                                  <Text style={{ fontSize: 12, color: colors.subtle }}>版本 {note.version || 1}</Text>
                                )}
                              </View>
                              <Text style={{ fontSize: 18, color: colors.subtle }}>›</Text>
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}

                    <PrimaryButton
                      title={
                        notesReading
                          ? '正在核对纪要…'
                          : !notesReady
                          ? '纪要状态待核对'
                          : isProcessing
                          ? '正在处理…'
                          : hasFailure
                          ? '选择模型与方式重试'
                          : linkedNotes.length > 0
                          ? '按其他方式再生成一版'
                          : '生成会议纪要'
                      }
                      disabled={notesReading || !notesReady || isProcessing || !!working || !!activeProgress || importing}
                      onPress={() => { setModelsReady(false); setSelected(item.id) }}
                    />
                  </View>

                  {exportFeedback?.id === item.id && exportFeedback.uri === item.uri && exportFeedback.view === focusContext.current.epoch && uiCurrent() && (
                    <Text accessibilityLiveRegion="polite" style={styles.subtitle}>
                      {exportFeedback.message}
                    </Text>
                  )}
                </View>
              )}
            />
          )
        })()
      ) : loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <Text style={styles.subtitle}>正在读取录音…</Text>
        </View>
      ) : (
        <View style={{ margin: 20, padding: 28, borderRadius: 16, backgroundColor: colors.canvasSoft, alignItems: 'center', gap: 6 }}>
          <Text style={styles.noteTitle}>该原录音已不可用</Text>
          <Text style={styles.subtitle}>可能已在此设备删除，请返回会议列表查看。</Text>
        </View>
      )}

      {/* Unified Animated Generation / Retry Bottom Sheet */}
      <BottomActionSheet
        visible={!!selectedRecord}
        title={selectedHasFailure ? '重新生成会议纪要' : '生成会议纪要'}
        onClose={() => { if (!working && !importing) setSelected(null) }}
      >
        {selectedRecord && (
          <View style={{ gap: 14 }}>
            <View style={{ gap: 6 }}>
              <Text numberOfLines={2} style={{ fontSize: 15.5, fontWeight: '600', color: colors.ink }}>
                {recordingDisplayName(selectedRecord)}
              </Text>
              {selectedHasTranscript && (
                <View style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, backgroundColor: colors.successSoft }}>
                  <Text style={{ fontSize: 12, color: colors.success, fontWeight: '500' }}>
                    ● 已保留原录音转写文字，本次直接生成纪要
                  </Text>
                </View>
              )}
            </View>

            {notesReading && <Text style={styles.subtitle}>正在核对已有纪要与版本…</Text>}
            {!notesReading && !notesReady && (
              <PrimaryButton secondary title="重新核对纪要" onPress={() => { void load() }} />
            )}
            {recordingASRBlocked(selectedRecord) && (
              <Text accessibilityRole="alert" style={{ fontSize: 13, color: colors.danger }}>{RECORDING_ASR_BLOCKED}</Text>
            )}

            <SummaryDepthSegmented
              value={summaryDepth}
              onChange={setSummaryDepth}
              disabled={!!working || importing}
            />

            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>特别关注（可选）</Text>
              <TextInput
                value={customFocus}
                onChangeText={setCustomFocus}
                editable={!working && !importing}
                placeholder="输入你希望重点提炼的内容…"
                placeholderTextColor={colors.subtle}
                style={{
                  minHeight: 40,
                  borderRadius: 10,
                  backgroundColor: colors.canvasSoft,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  color: colors.ink,
                  fontFamily,
                  fontSize: 13.5,
                }}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {QUICK_FOCUS_CHIPS.map(chip => (
                  <Pressable
                    key={chip.label}
                    onPress={() => setCustomFocus(chip.value)}
                    style={({ pressed }) => ({
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: pressed ? colors.primarySoft : colors.canvasSoft,
                    })}
                  >
                    <Text style={{ fontSize: 11.5, color: colors.muted, fontWeight: '500' }}>{chip.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <CloudModelPicker
              disabled={!!working || importing}
              onReady={setModelsReady}
              llmOnly={selectedHasTranscript}
              defaultExpanded={selectedHasFailure}
            />

            {selectedRecord.errorDetails?.status === 404 && selectedRecord.errorDetails.code === 'transcription_job_not_found' ? (
              <PrimaryButton
                title="重新提交并生成纪要"
                disabled={notesReading || !notesReady || !!working || !!activeProgress || importing || !modelsReady}
                onPress={() => {
                  const record = selectedRecord
                  const depth = summaryDepth
                  const focus = customFocus.trim()
                  setSelected(null)
                  void action(record, async () => {
                    await Sound.stopPlayer()
                    if (uiCurrent()) setPlaying(null)
                    const next = await restartMissingMeetingJob(record.id)
                    await generateRecording(next, text => { if (uiCurrent()) setPhase(text) }, false, { depth, customFocus: focus })
                  }, 'generation')
                }}
              />
            ) : (
              <PrimaryButton
                title={selectedHasFailure ? '使用所选模型重新生成' : '开始生成纪要'}
                disabled={
                  recordingASRBlocked(selectedRecord) ||
                  notesReading ||
                  !notesReady ||
                  !!working ||
                  !!activeProgress ||
                  importing ||
                  !modelsReady
                }
                onPress={() => {
                  if (recordingASRBlocked(selectedRecord) || !uiCurrent() || locked.current || activeProgress || importing || notesReading || !notesReady || !modelsReady) return
                  const record = selectedRecord
                  const depth = summaryDepth
                  const focus = customFocus.trim()
                  const epoch = identityEpoch()
                  setSelected(null)
                  void action(record, async () => {
                    const owner = await readAccountId()
                    if (!owner || identityEpoch() !== epoch) throw new SessionScopeChangedError()
                    await Sound.stopPlayer()
                    if (uiCurrent()) setPlaying(null)
                    if (identityEpoch() !== epoch || (await readAccountId()) !== owner || identityEpoch() !== epoch) throw new SessionScopeChangedError()
                    const createdNoteId = await generateRecording(record, text => { if (uiCurrent()) setPhase(text) }, false, { depth, customFocus: focus })
                    if (createdNoteId && uiCurrent()) onOpenNote(createdNoteId, record.id)
                  }, 'generation')
                }}
              />
            )}
          </View>
        )}
      </BottomActionSheet>

      {renaming && (
        <RenameDialog
          title={recordingDisplayName(renaming)}
          label="录音名称"
          onClose={() => setRenaming(null)}
          onSave={async title => {
            await renameRecording(renaming, title)
            await load()
          }}
        />
      )}
    </View>
  )
}
