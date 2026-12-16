import React, { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import FS from 'react-native-fs'
import { Text } from '../components/AppText'
import { ScreenHeader } from '../components/ScreenHeader'
import { PrimaryButton } from '../components/PrimaryButton'
import { AsyncState } from '../components/AsyncState'
import { colors, styles } from '../design-system/theme'
import { listDeletedNotes, setNoteDeleted } from '../lib/notes'
import { subscribeWorkspace } from '../lib/workspaceStorage'
import { readAccountId, sessionRevision } from '../lib/storage'
import type { Note } from '../types/api'

export function StorageScreen({ onBack, onFiles, onOpen }: { onBack: () => void; onFiles: () => void; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Note[]>([]), [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [space, setSpace] = useState(''), owner = useRef(''), mounted = useRef(true), sequence = useRef(0)
  const load = async () => {
    const epoch = ++sequence.current, generation = sessionRevision(), account = await readAccountId()
    if (!account) throw new Error('请登录后查看资料')
    const deleted = await listDeletedNotes(account)
    const valid = async () => mounted.current && epoch === sequence.current && sessionRevision() === generation && await readAccountId() === account
    if (!await valid()) return
    owner.current = account; setRows(deleted); setReady(true); setError('')
    try { const info = await FS.getFSInfo(); if (await valid()) setSpace(`设备可用 ${(info.freeSpace / 1073741824).toFixed(1)} GB`) } catch { /* File access remains available even if disk statistics fail. */ }
  }
  useEffect(() => {
    mounted.current = true
    const update = () => { void load().catch(cause => { if (mounted.current) setError(cause.message) }) }
    update(); const remove = subscribeWorkspace(update)
    return () => { mounted.current = false; sequence.current++; remove() }
  }, [])
  return <View style={[styles.screen, { backgroundColor: colors.canvasSoft }]}><ScreenHeader title="存储与回收站" onBack={onBack} backLabel="返回" />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={[styles.eyebrow, { fontSize: 12, paddingHorizontal: 6 }]}>本机存储</Text>
        <View style={[styles.card, { gap: 12 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <Text style={styles.noteTitle}>原文件与录音</Text>
            {!!space && <Text style={[styles.subtitle, { fontSize: 12 }]}>{space}</Text>}
          </View>
          <Text style={styles.subtitle}>录音和导入的原始文件保存在此设备。</Text>
          <PrimaryButton secondary title="查看原文件" onPress={onFiles} />
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={[styles.eyebrow, { fontSize: 12, paddingHorizontal: 6 }]}>回收站</Text>
        <View style={[styles.card, { gap: 12 }]}>
          <Text style={styles.subtitle}>已删除的会议纪要与笔记可在此恢复；已发布到飞书的文档不受影响。</Text>
          <AsyncState loading={!ready && !error} error={error} onRetry={() => void load().catch(cause => setError(cause.message))} retryLabel="重新读取" />
          {ready && !rows.length && <View style={{ paddingVertical: 18, borderRadius: 12, backgroundColor: colors.surfaceHover, alignItems: 'center' }}><Text style={styles.subtitle}>回收站为空</Text></View>}
          {rows.map(note => <View key={note.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.canvas }}><Text numberOfLines={2} style={[styles.noteTitle, { flex: 1 }]}>{note.title}</Text><PrimaryButton secondary style={{ minHeight: 36, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 }} title="恢复" disabled={busy} onPress={async () => {
            if (busy) return
            setBusy(true); setError('')
            try { await setNoteDeleted(note.id, false, owner.current); await load(); if (mounted.current && await readAccountId() === owner.current) onOpen(note.id) }
            catch (cause) { if (mounted.current) setError((cause as Error).message) }
            finally { if (mounted.current) setBusy(false) }
          }} /></View>)}
        </View>
      </View>
    </ScrollView>
  </View>
}
