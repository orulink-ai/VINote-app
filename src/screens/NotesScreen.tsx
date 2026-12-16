import { Text } from '../components/AppText'
import React, { useCallback, useRef, useState } from 'react'
import { Alert, FlatList, Pressable, ScrollView, View } from 'react-native'
import { ScreenHeader } from '../components/ScreenHeader'
import { WorkspaceIcon } from '../components/WorkspaceIcon'
import { PrimaryButton } from '../components/PrimaryButton'
import { colors, styles } from '../design-system/theme'
import { markdownPreview } from '../lib/markdown'
import { Field } from '../components/Field'
import { listNotes } from '../lib/notes'
import type { Note } from '../types/api'
import { subscribeWorkspace } from '../lib/workspace'
import { AsyncState } from '../components/AsyncState'
import { ContentIntake } from '../components/ContentIntake'
import { groupMeetings, isMeetingGroup, type MeetingRow } from '../lib/meetingGroups'
import { readMeetingGroupSources } from '../lib/meetingGroupSources'
import { identityEpoch, subscribeIdentity } from '../lib/sessionIdentity'
import { readAccountId } from '../lib/storage'
import { readCurrentIntakeHistory, type IntakeHistoryRecord, type IntakeHistoryTarget } from '../lib/intakeHistory'

/** Parent retains separate view snapshots per category; this contains no note data. */
export type NotesView = { query: string; filter: string; project: string }
import { displayRecordingTitle as displayContentTitle } from '../features/recording/recordingTitle'
const contentPreview = (note: Note) => {
  const preview = markdownPreview(note.content)
  const title = displayContentTitle(note.title)
  return preview.startsWith(title) ? preview.slice(title.length).trimStart() : preview
}

export function NotesScreen({
  onOpen,
  onNew,
  revision,
  onRecord,
  onImport,
  onOpenIntake,
  initialProject = '',
  onBack,
  onOriginals,
  kind = 'all',
  onChangeKind,
  view,
  onViewChange,
  initialNotes,
  onNotesChange,
}: {
  onOpen: (id: string) => void
  onNew?: () => void
  revision?: number
  onRecord?: () => void
  onImport?: (mode?: 'url' | 'file') => void
  onOpenIntake?: (target: IntakeHistoryTarget) => void
  initialProject?: string
  onBack?: () => void
  onOriginals?: () => void
  kind?: 'all' | 'meeting' | 'note'
  onChangeKind?: (kind: 'meeting' | 'note') => void
  view?: NotesView
  onViewChange?: (value: NotesView) => void
  initialNotes?: Note[]
  onNotesChange?: (notes: Note[]) => void
}) {
  const [localView, setLocalView] = useState<NotesView>({ query: '', filter: '全部', project: initialProject })
  const currentView = view ?? localView
  const { query, filter } = currentView
  const project = initialProject || currentView.project
  const updateView = (patch: Partial<NotesView>) => {
    const next = { ...currentView, ...patch }
    next.project = initialProject || next.project
    if (!view) setLocalView(next)
    onViewChange?.(next)
  }
  const [batch, setBatch] = useState(() => ({ notes: initialNotes ?? [], epoch: identityEpoch() }))
  const { notes, epoch: rowEpoch } = batch
  const [loading, setLoading] = useState(initialNotes === undefined)
  const [error, setError] = useState('')
  const [sourceProof, setSourceProof] = useState<Awaited<ReturnType<typeof readMeetingGroupSources>>>()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [activeIntake, setActiveIntake] = useState<IntakeHistoryRecord | null>(null)
  const loadEpoch = useRef(0)
  const sourceRead = useRef(0)
  const refreshing = useRef(false)
  const readPending = useRef<Promise<void> | null>(null)
  const readAgain = useRef(false)
  const hasCache = useRef(initialNotes !== undefined)
  const onRows = useRef(onNotesChange)
  onRows.current = onNotesChange
  const load = useCallback(() => {
    if (readPending.current) { readAgain.current = true; return readPending.current }
    const epoch = ++loadEpoch.current
    if (!hasCache.current) setLoading(true)
    const job = (async () => {
      do {
        readAgain.current = false
        try {
          const sourceRequest = ++sourceRead.current
          const identity = identityEpoch()
          const result = await listNotes()
          if (identity !== identityEpoch()) return
          if (epoch !== loadEpoch.current) return
          hasCache.current = true
          setSourceProof(undefined)
          setBatch({ notes: result, epoch: identity }); setError(''); onRows.current?.(result)
          if (kind === 'note') {
            void readAccountId().then(owner => owner ? readCurrentIntakeHistory(owner) : null).then(record => {
              if (identity === identityEpoch() && epoch === loadEpoch.current) setActiveIntake(record)
            }).catch(() => {})
          }
          // Bodies are ready independently of original metadata. Only this exact
          // list read may enrich its display, never a newer list or another identity.
          if (kind !== 'note' && result.some(note => (note.source_type || '').startsWith('meeting'))) {
            void readMeetingGroupSources(result).then(proof => {
              if (identity === identityEpoch() && proof.epoch === identity && epoch === loadEpoch.current && sourceRequest === sourceRead.current) setSourceProof(proof)
            }).catch(() => { /* Keep the independent complete bodies readable. */ })
          }
        } catch (e) {
          if (epoch === loadEpoch.current) setError(e instanceof Error ? e.message : '加载失败，请重试')
        } finally {
          if (epoch === loadEpoch.current) setLoading(false)
        }
      } while (readAgain.current && epoch === loadEpoch.current)
    })()
    readPending.current = job
    void job.finally(() => { if (readPending.current === job) readPending.current = null })
    return job
  }, [kind])
  const refresh = useCallback(async () => {
    if (refreshing.current) return
    const identity = identityEpoch()
    refreshing.current = true
    setLoading(true)
    try { await load() }
    catch (cause) { if (identity === identityEpoch()) setError(cause instanceof Error ? cause.message : '读取失败，已保存内容仍可阅读') }
    finally { if (identity === identityEpoch()) { refreshing.current = false; setLoading(false) } }
  }, [load])
  React.useEffect(() => {
    void load()
    const unsubscribe = subscribeWorkspace(() => void load())
    return unsubscribe
  }, [load, revision])
  React.useEffect(() => () => { ++loadEpoch.current; ++sourceRead.current }, [])
  React.useEffect(() => subscribeIdentity(() => {
    ++loadEpoch.current; ++sourceRead.current
    readPending.current = null; readAgain.current = false; hasCache.current = false
    refreshing.current = false
    setSourceProof(undefined); setExpanded(new Set()); setActiveIntake(null); setBatch({ notes: [], epoch: identityEpoch() }); setLoading(false); setError('')
  }), [])
  const contentLabel = kind === 'meeting' ? '会议' : kind === 'note' ? '笔记' : '内容'
  const hasFilters = !!query.trim() || filter !== '全部' || (!initialProject && !!project)
  const clearFilters = () => updateView({ query: '', filter: '全部', project: initialProject })
  const projects = [...new Set(notes.map(note => note.project).filter((value): value is string => !!value))]
  // Filter each content object first; expanding never reveals archived/project/search exclusions.
  const visible = notes.filter(note => !note.deleted && (kind === 'all' || ((note.source_type || '').startsWith('meeting') ? kind === 'meeting' : kind === 'note'))).filter(note => !project || note.project === project).filter(note => (filter === '归档' ? note.archived : !note.archived) && (filter === '文字' ? ['text', 'file', 'document', 'transcript'].includes(note.source_type || '') : filter === '会议' ? (note.source_type || '').startsWith('meeting') : filter === '音视频' ? ['audio', 'video'].includes(note.source_type || '') : true)).filter(note => !query.trim() || (note.title + markdownPreview(note.content) + (note.tags || []).join(' ')).toLowerCase().includes(query.trim().toLowerCase()))
  const hasContentInCategory = notes.some(note => !note.deleted && (kind === 'all' || ((note.source_type || '').startsWith('meeting') ? kind === 'meeting' : kind === 'note')))
  const grouped = sourceProof && sourceProof.epoch === identityEpoch() && kind !== 'note'
    ? groupMeetings(visible, sourceProof.owner, sourceProof.sources) : visible
  const rows: MeetingRow[] = grouped.flatMap(row => isMeetingGroup(row) && expanded.has(row.id) ? [row, ...row.notes] : [row])
  const filters = <View style={{ gap: 9, marginBottom: 10 }}><View style={{ gap: 9, paddingTop: 2 }}>
    <Field search hideLabel label={`搜索${contentLabel}`} value={query} onChangeText={value => updateView({ query: value })} placeholder="搜索文字笔记、网页剪藏或文档资料" style={{ minHeight: 36, paddingVertical: 6, backgroundColor: colors.canvasSoft, borderWidth: 0, borderRadius: 10 }} />
    {(hasContentInCategory || hasFilters) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {(kind === 'meeting' ? ['全部', '归档'] : ['全部', '文字', '音视频', '归档']).map(label => <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: label === filter }} onPress={() => updateView({ filter: label })} style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, justifyContent: 'center', backgroundColor: label === filter ? colors.primarySoft : colors.canvasSoft }}><Text style={{ fontSize: 12.5, fontWeight: label === filter ? '600' : '500', color: label === filter ? colors.primary : colors.muted }}>{label === '文字' ? '文档与文字' : label}</Text></Pressable>)}
    </View>}
    {!initialProject && projects.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {['', ...projects].map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: project === value }} onPress={() => updateView({ project: value })} style={{ paddingHorizontal: 12, paddingVertical: 5, justifyContent: 'center', borderRadius: 999, backgroundColor: project === value ? colors.primarySoft : colors.canvasSoft }}><Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: project === value ? '600' : '500', color: project === value ? colors.primary : colors.muted }}>{value || '全部项目'}</Text></Pressable>)}
    </ScrollView>}
    </View>
    <AsyncState error={error} retryLabel="重新读取" onRetry={() => void refresh()} />
  </View>
  const openCreateSheet = () => {
    const options: { text: string; onPress?: () => void; style?: 'cancel' }[] = []
    if (onNew) options.push({ text: '新建文字笔记', onPress: onNew })
    if (onImport) {
      options.push({ text: '导入网页或视频链接', onPress: () => onImport('url') })
      options.push({ text: '导入本地文档', onPress: () => onImport('file') })
    }
    options.push({ text: '取消', style: 'cancel' })
    Alert.alert('新建或导入笔记', undefined, options)
  }
  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={initialProject || (kind === 'meeting' ? '会议' : '笔记')}
        onBack={onBack}
        backLabel="返回项目"
        right={
          kind === 'meeting' && onRecord ? (
            <PrimaryButton title="录制会议" onPress={onRecord} />
          ) : (onNew || onImport) && kind !== 'meeting' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="新建或导入笔记"
              onPress={openCreateSheet}
              style={({ pressed }) => ({
                width: 34,
                height: 34,
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
                transform: [{ scale: pressed ? 0.92 : 1 }],
              })}
            >
              <Text style={{ fontSize: 20, fontWeight: '500', color: colors.ink, lineHeight: 22 }}>+</Text>
            </Pressable>
          ) : undefined
        }
      />
      {onChangeKind && <View style={{ paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', gap: 8 }}>{([{ kind: 'meeting', label: '会议' }, { kind: 'note', label: '笔记' }] as const).map(item => <Pressable key={item.kind} accessibilityRole="tab" accessibilityState={{ selected: kind === item.kind }} accessibilityLabel={item.label} onPress={() => onChangeKind(item.kind)} style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 14, backgroundColor: kind === item.kind ? colors.primarySoft : colors.canvas }}><Text style={styles.noteTitle}>{item.label}</Text></Pressable>)}</View>}
      {kind === 'meeting' && <View style={{ paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', gap: 8 }}>
        {onImport && <PrimaryButton style={{ flex: 1 }} secondary title="导入音频" onPress={() => onImport()} />}
        {onOriginals && <PrimaryButton style={{ flex: 1 }} secondary title="会议原文件" onPress={onOriginals} />}
      </View>}
      {kind !== 'meeting' && onImport && <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={styles.eyebrow}>从资料创建</Text>
          {kind === 'note' && onOriginals && <Pressable accessibilityRole="button" onPress={onOriginals} style={{ minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' }}><Text style={[styles.subtitle, { color: colors.navigationAccent }]}>管理原文件 ›</Text></Pressable>}
        </View>
        <ContentIntake onImport={onImport} />
        {activeIntake && (
          <Pressable
            accessibilityRole="button"
            disabled={!activeIntake.target || !onOpenIntake}
            onPress={() => { if (activeIntake.target && onOpenIntake) onOpenIntake(activeIntake.target) }}
            style={({ pressed }) => ({
              paddingHorizontal: 14,
              paddingVertical: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.primary,
              backgroundColor: colors.primarySoft,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.ink }}>{activeIntake.title}</Text>
              <Text numberOfLines={1} style={{ fontSize: 12, color: colors.primary }}>{activeIntake.status}</Text>
            </View>
            {activeIntake.target && onOpenIntake && <Text style={{ fontSize: 12, fontWeight: '600', color: colors.primary }}>{activeIntake.action} ›</Text>}
          </Pressable>
        )}
      </View>}
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingBottom: 108,
          gap: 10,
        }}
        data={rows}
        extraData={expanded}
        refreshing={loading}
        onRefresh={() => void refresh()}
        keyExtractor={item => item.id}
        ListHeaderComponent={filters}
        ListEmptyComponent={
          !error ? (
            <View style={[styles.card, { marginTop: 12, alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 10 }]}>
              <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
                <WorkspaceIcon name={kind === 'meeting' ? 'record' : 'content'} color={colors.navigationAccent} />
              </View>
              <Text style={[styles.noteTitle, { fontSize: 16, textAlign: 'center' }]}>
                {loading
                  ? '正在加载…'
                  : hasFilters
                  ? `没有找到匹配的${contentLabel}`
                  : kind === 'meeting' ? `${initialProject ? '当前项目' : ''}还没有会议纪要` : `${initialProject ? '当前项目' : ''}还没有保存的${contentLabel}`}
              </Text>
              {!loading && <Text style={[styles.subtitle, { textAlign: 'center' }]}>
                {hasFilters
                  ? '试试其他关键词，或清除筛选。'
                  : kind === 'meeting' ? '保存录音后，可在会议中生成纪要。' : '写一篇笔记，或从链接、文件生成。'}
              </Text>}
              {!loading && hasFilters && <PrimaryButton tertiary title="清除筛选" onPress={clearFilters} />}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => isMeetingGroup(item) ? (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded.has(item.id) }}
            accessibilityLabel={`${item.notes[0].title.slice(0, 120)}，同一会议的${item.notes.length}份纪要，${expanded.has(item.id) ? '收起' : '展开'}`}
            onPress={() => { if (rowEpoch !== identityEpoch()) return; setExpanded(current => { const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next }) }}
            style={[styles.listRow, { padding: 14, borderRadius: 12, gap: 6, backgroundColor: colors.card, minHeight: 44 }]}>
            <Text style={styles.eyebrow}>同一会议 · {item.notes.length}份纪要</Text>
            <Text numberOfLines={2} style={styles.noteTitle}>{item.notes[0].title}</Text>
            <Text style={styles.subtitle}>{expanded.has(item.id) ? '收起纪要' : '展开查看各份纪要'}</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessible
            accessibilityLabel={`${item.title.slice(0, 120)}，${(item.source_type || '').startsWith('meeting') ? '会议纪要' : item.source_type === 'text' ? '文字笔记' : '总结笔记'}，当前正文`}
            style={({ pressed }) => [
              styles.card,
              { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 14 },
              { backgroundColor: pressed ? colors.surfaceHover : colors.card },
            ]}
            onPress={() => { if (rowEpoch === identityEpoch()) onOpen(item.id) }}
          >
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' }}><WorkspaceIcon name={(item.source_type || '').startsWith('meeting') ? 'record' : 'content'} color={colors.navigationAccent} /></View>
            <View style={{ flex: 1, gap: 6 }}><View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <Text style={styles.eyebrow}>
                {(item.source_type || '').startsWith('meeting') ? '会议纪要' : item.source_type === 'text' ? '文字笔记' : '总结笔记'}
              </Text>
              <Text style={[styles.subtitle, { fontSize: 12 }]}>
                {item.created_at ? new Date(item.created_at).toLocaleDateString('zh-CN') : '来源日期未保存'}
              </Text>
            </View>
            <Text numberOfLines={2} style={styles.noteTitle}>{displayContentTitle(item.title)}</Text>
            {!!item.source_device && item.source_type !== 'text' && !item.task_id && <Text style={styles.subtitle}>来源设备：{item.source_device}</Text>}
            <Text numberOfLines={2} style={styles.subtitle}>
              {contentPreview(item)}
            </Text>
            </View><Text style={{ fontSize: 20, color: colors.muted }}>›</Text>
          </Pressable>
        )}
      />
    </View>
  )
}
