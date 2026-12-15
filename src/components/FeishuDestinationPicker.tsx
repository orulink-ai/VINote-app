import React, { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { Text } from './AppText'
import { Field } from './Field'
import { PrimaryButton } from './PrimaryButton'
import { AsyncState } from './AsyncState'
import { colors, styles } from '../design-system/theme'
import { readAccountId } from '../lib/storage'
import { identityEpoch, subscribeIdentity } from '../lib/sessionIdentity'
import { feishuApi, type FeishuDestination } from '../lib/feishu'

type DestinationItem = FeishuDestination & { name: string; has_child?: boolean }
export function FeishuDestinationPicker({ value, onChange, disabled, onChecked, showCheck = true, resolvedLabel }: { value: FeishuDestination; onChange: (value: FeishuDestination) => void; disabled?: boolean; onChecked?: (allowed: boolean) => void; showCheck?: boolean; resolvedLabel?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [verified, setVerified] = useState('')
  const [selectedName, setSelectedName] = useState('')
  const displaySelectedName = selectedName || resolvedLabel || ''
  const [manualOpen, setManualOpen] = useState(false)
  const [items, setItems] = useState<DestinationItem[]>([]), [cursor, setCursor] = useState(''), [browseTarget, setBrowseTarget] = useState<FeishuDestination | null>(null)
  const [history, setHistory] = useState<FeishuDestination[]>([])
  const [browseFailure, setBrowseFailure] = useState<{ target: FeishuDestination; pageToken: string; remember: boolean } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const signature = JSON.stringify(value), renderedEpoch = identityEpoch()
  const sequence = useRef(0), working = useRef(false), mounted = useRef(true)
  const checkedRef = useRef(onChecked); checkedRef.current = onChecked
  const valueRef = useRef(signature); valueRef.current = signature
  const disabledRef = useRef(disabled); disabledRef.current = disabled
  const invalidate = () => {
    sequence.current++; working.current = false; setBusy(false); setVerified(''); setError('')
    checkedRef.current?.(false)
  }
  useEffect(() => { invalidate() }, [signature])
  useEffect(() => {
    mounted.current = true
    const unsubscribe = subscribeIdentity(() => {
      invalidate(); setItems([]); setCursor(''); setHistory([]); setBrowseTarget(null); setBrowseFailure(null); setLoaded(false)
    })
    return () => { mounted.current = false; sequence.current++; working.current = false; unsubscribe() }
  }, [])
  const change = (next: FeishuDestination) => {
    if (!mounted.current || renderedEpoch !== identityEpoch() || signature !== valueRef.current || disabledRef.current || working.current) return
    invalidate(); onChange(next)
  }
  const begin = () => {
    if (!mounted.current || renderedEpoch !== identityEpoch() || signature !== valueRef.current || disabledRef.current || working.current) return null
    const request = ++sequence.current, epoch = identityEpoch(), selected = valueRef.current
    working.current = true; setBusy(true); setError(''); setVerified(''); checkedRef.current?.(false)
    const current = () => mounted.current && request === sequence.current && epoch === identityEpoch() && selected === valueRef.current
    const owner = async () => {
      const account = await readAccountId()
      if (!current() || !account) throw new Error('原位置核验已停止，请重新核验当前账号的位置')
      return account
    }
    const guard = async (account: string) => {
      if (!current() || await readAccountId() !== account || !current()) throw new Error('账号或位置已变化，原核验结果不可使用')
    }
    const finish = () => { if (current()) { working.current = false; setBusy(false) } }
    const fail = (cause: unknown) => { if (current()) { checkedRef.current?.(false); setError(cause instanceof Error ? cause.message : '位置读取失败') } }
    return { owner, guard, current, finish, fail }
  }
  const browse = async (target: FeishuDestination, pageToken = '', remember = true) => {
    const request = begin()
    if (!request) return false
    setBrowseFailure(null)
    try {
      const owner = await request.owner()
      const query = new URLSearchParams({ kind: target.kind === 'wiki' ? 'wiki' : 'folder', folder_token: target.folder_token || '', space_id: target.space_id || '', parent_node_token: target.node_token || '', page_token: pageToken })
      const result = await feishuApi<{ items: DestinationItem[]; has_more: boolean; page_token: string }>(`/destinations?${query}`, {}, owner)
      await request.guard(owner)
      if (!pageToken && remember && browseTarget && JSON.stringify(target) !== JSON.stringify(browseTarget)) setHistory(previous => [...previous, browseTarget])
      setLoaded(true)
      setItems(current => pageToken ? [...current, ...result.items] : result.items); setCursor(result.has_more ? result.page_token : ''); setBrowseTarget(target)
      return true
    } catch (cause) {
      if (request.current()) setBrowseFailure({ target, pageToken, remember })
      request.fail(cause); return false
    } finally { request.finish() }
  }
  const check = async () => {
    const request = begin()
    if (!request) return
    const selected = { ...value }
    try {
      const owner = await request.owner()
      const result = await feishuApi<{ name?: string; path?: string[]; path_complete: boolean; reason?: string; can_create: boolean; can_attempt_create?: boolean; permission_state: string }>('/destinations/check', { method: 'POST', body: JSON.stringify(selected) }, owner)
      await request.guard(owner)
      checkedRef.current?.(result.can_attempt_create === true)
      const resolvedName = result.path?.join(' / ') || result.name || ''
      if (resolvedName) setSelectedName(resolvedName)
      setVerified(`${result.path_complete ? '位置' : '已核验路径片段'}：${resolvedName || '目标位置'} · ${result.can_create === true ? '已核验创建权限' : result.can_attempt_create === true ? '目录可读，创建权限将在提交时核验' : '当前不可创建'}${result.reason ? `：${result.reason}` : ''}`)
    } catch (cause) { request.fail(cause) } finally { request.finish() }
  }
  const hasTarget = value.kind === 'personal' || (value.kind === 'folder' ? !!value.folder_token?.trim() : !!value.space_id?.trim() && !!value.node_token?.trim())
  return <View style={{ gap: 10 }}>
    <Text style={[styles.label, { marginBottom: 0 }]}>文档位置</Text>
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: colors.surfaceHover, padding: 4, borderRadius: 14, gap: 4 }}>{([{ kind: 'personal', label: '个人云文档' }, { kind: 'folder', label: '共享目录' }, { kind: 'wiki', label: '知识库' }] as const).map(item => <Pressable key={item.kind} accessibilityRole="radio" accessibilityLabel={item.label} accessibilityState={{ checked: value.kind === item.kind, disabled: !!disabled || busy }} disabled={disabled || busy} onPress={() => { if (value.kind !== item.kind) { setItems([]); setCursor(''); setBrowseTarget(null); setHistory([]); setBrowseFailure(null); setLoaded(false); setSelectedName(''); setManualOpen(false); change({ kind: item.kind }) } }} style={{ flex: 1, minHeight: 38, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: value.kind === item.kind ? colors.card : 'transparent', shadowColor: '#1C1917', shadowOpacity: value.kind === item.kind ? 0.06 : 0, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: value.kind === item.kind ? 1 : 0 }}><Text style={[styles.subtitle, { fontSize: 13 }, value.kind === item.kind && { color: colors.ink, fontWeight: '600' }]}>{item.label}</Text></Pressable>)}</View>
    {value.kind !== 'personal' && (
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.canvas, gap: 4 }}>
        <Text style={{ fontSize: 12, fontWeight: '600', color: hasTarget ? colors.ink : colors.muted }}>
          {hasTarget ? (displaySelectedName ? `已选位置：${displaySelectedName}` : '已指定目标位置') : `尚未选择${value.kind === 'wiki' ? '知识库节点' : '共享文件夹'}`}
        </Text>
        <Text style={styles.subtitle}>
          {hasTarget ? '可点击下方重新浏览更换，或核验写入权限。' : '点击下方直接从飞书目录浏览选择，无需手填 ID。'}
        </Text>
      </View>
    )}
    {value.kind !== 'personal' && <PrimaryButton secondary title={value.kind === 'wiki' ? '浏览知识空间' : '浏览可见文件夹'} loading={busy} disabled={disabled || busy} onPress={() => void browse({ kind: value.kind })} />}
    {history.length > 0 && <PrimaryButton tertiary title="返回上一级位置" disabled={disabled || busy} onPress={async () => { const epoch = identityEpoch(), selected = valueRef.current; if (await browse(history[history.length - 1], '', false) && mounted.current && epoch === identityEpoch() && selected === valueRef.current) setHistory(previous => previous.slice(0, -1)) }} />}
    {loaded && !items.length && !error && <Text style={styles.subtitle}>{cursor ? '当前页没有可见位置，请继续读取下一页。' : '此处没有可见位置，可返回上级或填写已知标识。'}</Text>}
    {items.length > 0 && (
      <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.canvas }}>
        {items.map((item, idx) => (
          <View key={`${item.kind}:${item.folder_token || item.space_id}:${item.node_token || ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: idx ? 1 : 0, borderColor: colors.line, backgroundColor: colors.card }}>
            <Text numberOfLines={1} style={[styles.noteBody, { flex: 1, fontWeight: '500' }]}>{item.name}</Text>
            {(item.kind === 'folder' || !!item.node_token) && <PrimaryButton secondary style={{ minHeight: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }} title="选择此位置" disabled={disabled || busy} onPress={() => { setSelectedName(item.name); change(item.kind === 'folder' ? { kind: 'folder', folder_token: item.folder_token } : { kind: 'wiki', space_id: item.space_id, node_token: item.node_token }) }} />}
            {item.kind === 'folder' || item.has_child ? <PrimaryButton tertiary style={{ minHeight: 34, paddingHorizontal: 8, paddingVertical: 6 }} title="进入子目录" disabled={busy || disabled} onPress={() => void browse(item)} /> : null}
          </View>
        ))}
      </View>
    )}
    {!!cursor && browseTarget && <PrimaryButton secondary title="继续读取下一页" disabled={busy || disabled} onPress={() => void browse(browseTarget, cursor)} />}
    {value.kind === 'personal' && <Text style={styles.subtitle}>默认保存到你的飞书个人云文档。</Text>}
    {showCheck && <PrimaryButton tertiary={value.kind !== 'personal' && !hasTarget} secondary={value.kind === 'personal' || hasTarget} title="核验位置与权限" disabled={disabled || busy || (value.kind !== 'personal' && !hasTarget)} loading={busy} onPress={() => void check()} />}
    {!!verified && <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.success }]}>{verified}</Text>}
    {value.kind !== 'personal' && (
      <View style={{ gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: manualOpen }} onPress={() => setManualOpen(open => !open)} style={{ paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[styles.subtitle, { fontSize: 12 }]}>手动填写位置标识（高级）</Text>
          <Text style={[styles.subtitle, { fontSize: 13 }]}>{manualOpen ? '收起' : '›'}</Text>
        </Pressable>
        {manualOpen && value.kind === 'folder' && <Field label="文件夹 token" value={value.folder_token || ''} onChangeText={folder_token => { setSelectedName(''); change({ kind: 'folder', folder_token }) }} editable={!disabled && !busy} />}
        {manualOpen && value.kind === 'wiki' && <><Field label="知识空间 ID" value={value.space_id || ''} onChangeText={space_id => { setSelectedName(''); change({ ...value, space_id }) }} editable={!disabled && !busy} /><Field label="父节点 token" value={value.node_token || ''} onChangeText={node_token => { setSelectedName(''); change({ ...value, node_token }) }} editable={!disabled && !busy} /></>}
      </View>
    )}
    <AsyncState error={error} retryLabel="重新读取此位置" onRetry={browseFailure ? () => void browse(browseFailure.target, browseFailure.pageToken, browseFailure.remember) : undefined} />
  </View>
}
