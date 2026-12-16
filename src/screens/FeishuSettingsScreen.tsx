import { feishuVerificationUnavailable, feishuVerificationMessage } from '../lib/feishuConnectionState'
import { Text } from '../components/AppText'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  Image,
  Alert,
  BackHandler,
  Linking,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native'
import { feishuApi, type FeishuGroup, type FeishuStatus, type FeishuAuthorization } from '../lib/feishu'
import { SettingsCheckbox } from '../components/SettingsCheckbox'
import { ScreenHeader } from '../components/ScreenHeader'
import { WorkspaceIcon } from '../components/WorkspaceIcon'
import { BottomActionSheet } from '../components/BottomActionSheet'
import { PrimaryButton } from '../components/PrimaryButton'
import { colors, styles } from '../design-system/theme'
import { FeishuApplicationSetup } from '../components/FeishuApplicationSetup'
import { FeishuDestinationPicker } from '../components/FeishuDestinationPicker'
import { readAccountId } from '../lib/storage'
import { readFeishuLocalPreferencesState, resolveFeishuPreferences, saveFeishuLocalPreferences } from '../lib/feishuLocalPreferences'
import { identityEpoch, subscribeIdentity } from '../lib/sessionIdentity'

export function FeishuSettingsScreen({ onBack, navigationGuard }: {
  onBack: () => void
  navigationGuard?: React.MutableRefObject<((destination: () => void) => void) | undefined>
}) {
  const [value, setValue] = useState<FeishuStatus | null>(null)
  const verificationUnavailable = feishuVerificationUnavailable(value)
  const [groups, setGroups] = useState<FeishuGroup[]>([])
  const [groupPicker, setGroupPicker] = useState(false)
  const [groupError, setGroupError] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [saveFailed, setSaveFailed] = useState(false)
  const [message, setMessage] = useState('')
  const [authUrl, setAuthUrl] = useState('')
  const [authorization, setAuthorization] = useState<FeishuAuthorization | null>(null)
  const [authExpired, setAuthExpired] = useState(false)
  const [connectionExpanded, setConnectionExpanded] = useState(false)
  const [localDefaults, setLocalDefaults] = useState(false)
  const [destinationLabel, setDestinationLabel] = useState('')
  const draftScope = useRef<{ owner: string; epoch: number } | null>(null)
  const savedPrefsRef = useRef<string>('')
  const prefsSnapshot = (item: Pick<FeishuStatus, 'notify_self' | 'groups' | 'destination_config' | 'permission_policy'>) =>
    JSON.stringify({
      notify_self: item.notify_self ?? true,
      groups: [...(item.groups || [])].sort(),
      destination_config: item.destination_config || { kind: 'personal' },
      permission_policy: item.permission_policy || 'private',
    })
  const destinationComplete = (dest?: FeishuStatus['destination_config']) =>
    !dest || dest.kind === 'personal' || (dest.kind === 'folder' ? !!dest.folder_token?.trim() : !!dest.space_id?.trim() && !!dest.node_token?.trim())
  const section = { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16, paddingVertical: 16, gap: 12, borderRadius: 20, shadowColor: '#1C1917', shadowOpacity: 0.035, shadowRadius: 10, shadowOffset: { width: 0, height: 2 }, elevation: 1 } as const
  const load = async (preserveDraft = true) => {
    const epoch = identityEpoch()
    setBusy(true)
    setError('')
    setSaveFailed(false)
    try {
      const owner = await readAccountId()
      if (!owner) throw new Error('请重新登录')
      const status = await feishuApi<FeishuStatus>('/status', {}, owner)
      const local = await readFeishuLocalPreferencesState(owner)
      const resolved = resolveFeishuPreferences(status, local)
      const next = { ...status, ...resolved.preferences, auto_publish: false }
      if (identityEpoch() !== epoch || await readAccountId() !== owner || identityEpoch() !== epoch) return false
      const sameDraft = draftScope.current?.owner === owner && draftScope.current?.epoch === epoch
      draftScope.current = { owner, epoch }
      setLocalDefaults(resolved.source === 'default')
      if (resolved.source === 'cloud' && !local.exists) {
        void saveFeishuLocalPreferences(owner, resolved.preferences).catch(() => {})
      }
      savedPrefsRef.current = prefsSnapshot(next)
      setValue(current => dirty && preserveDraft && sameDraft && current ? { ...next, notify_self: current.notify_self, groups: current.groups, auto_publish: current.auto_publish, destination_config: current.destination_config, permission_policy: current.permission_policy } : next)
      if (!preserveDraft || !dirty) setDirty(false)
      setGroupError('')
      setDestinationLabel('')
      if (next.connected && !next.expired && !feishuVerificationUnavailable(next)) {
        try { const found = await feishuApi<FeishuGroup[]>('/groups', {}, owner); if (identityEpoch() !== epoch || await readAccountId() !== owner || identityEpoch() !== epoch) return false; setGroups(found) }
        catch (cause) { if (identityEpoch() !== epoch) return false; setGroupError((cause as Error).message) }
        if (next.destination_config && next.destination_config.kind !== 'personal' && destinationComplete(next.destination_config)) {
          try {
            const checked = await feishuApi<{ name?: string; path?: string[] }>('/destinations/check', { method: 'POST', body: JSON.stringify(next.destination_config) }, owner)
            if (identityEpoch() === epoch && await readAccountId() === owner) {
              const label = checked?.path?.join(' / ') || checked?.name || ''
              if (label) setDestinationLabel(label)
            }
          } catch { /* Best-effort label lookup; user can still verify manually. */ }
        }
        if (authUrl) {
          setAuthUrl('')
          setAuthorization(null)
          setMessage(dirty ? '已连接飞书，未保存修改仍需保存。' : '飞书连接已核验')
        }
      } else {
        setGroups([])
        if (authUrl) setMessage(feishuVerificationUnavailable(next) ? feishuVerificationMessage : next.expired ? '授权仍已过期，请继续授权后核验。' : '尚未完成连接，请继续授权后核验。')
      }
      return true
    } catch (cause) {
      if (identityEpoch() !== epoch) return false
      if ((cause as { code?: string }).code === 'FEISHU_NOT_CONFIGURED') {
        setValue({ configured: false, connected: false, expired: false, name: '', notify_self: true, groups: [], auto_publish: false })
        return false
      }
      setError((cause as Error).message)
      return false
    } finally {
      if (identityEpoch() === epoch) setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => subscribeIdentity(() => {
    draftScope.current = null
    setValue(null); setGroups([]); setGroupPicker(false); setDirty(false); setBusy(false); setLocalDefaults(false)
    setAuthUrl(''); setAuthorization(null); setMessage(''); setError('账号已切换，请重新打开飞书设置。')
  }), [])
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    if (!authorization) return
    const timer = setTimeout(() => setAuthExpired(true), Math.max(0, authorization.expires_at * 1000 - Date.now()))
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void loadRef.current() })
    return () => { clearTimeout(timer); listener.remove() }
  }, [authorization])
  const change = (patch: Partial<FeishuStatus>) => {
    setValue(current => {
      if (!current) return current
      const updated = { ...current, ...patch }
      const changed = prefsSnapshot(updated) !== savedPrefsRef.current
      const nonDestChanged = JSON.stringify({ notify_self: updated.notify_self, groups: [...(updated.groups || [])].sort() })
        !== JSON.stringify({ notify_self: current.notify_self, groups: [...(current.groups || [])].sort() })
      const nextDirty = changed && (destinationComplete(updated.destination_config) || nonDestChanged)
      setDirty(nextDirty)
      return updated
    })
    setMessage('')
  }
  const leave = (destination: () => void) =>
    dirty
      ? Alert.alert('修改尚未保存', '离开会丢弃本次修改。', [
          { text: '继续编辑' },
          { text: '丢弃修改', onPress: destination },
        ])
      : destination()
  const back = () => leave(onBack)
  useEffect(() => {
    if (!navigationGuard) return
    navigationGuard.current = leave
    return () => { navigationGuard.current = undefined }
  }, [dirty, navigationGuard])
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      back()
      return true
    })
    return () => handler.remove()
  }, [dirty, onBack])
  const disabled = verificationUnavailable || busy || !value?.connected || value?.expired
  const refreshGroups = async () => {
    setBusy(true)
    setGroupError('')
    try {
      setGroups(await feishuApi<FeishuGroup[]>('/groups'))
    } catch (cause) {
      setGroupError((cause as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={[styles.screen, { backgroundColor: colors.canvasSoft }]}>
      <ScreenHeader title="飞书设置" onBack={back} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        {error ? (
          <View
            style={{
              gap: 12,
              paddingVertical: 22,
              borderBottomWidth: 1,
              borderColor: colors.line,
            }}
          >
            <Text accessibilityRole="alert" style={{ color: colors.danger }}>
              {error}
            </Text>
            <PrimaryButton
              secondary
              title="重新加载"
              disabled={busy}
              onPress={() => void load()}
            />
          </View>
        ) : null}
        {message ? (
          <Text accessibilityLiveRegion="polite" style={styles.subtitle}>
            {message}
          </Text>
        ) : null}
        {busy && !value ? <ActivityIndicator color={colors.ink} /> : null}
        {value && !value.configured ? <View style={styles.card}><Text style={styles.noteTitle} accessibilityRole="alert">授权服务尚未就绪</Text><Text style={styles.subtitle}>当前无法生成有效的授权链接，笔记和会议纪要仍可正常保存。尚缺：{(value.setup?.missing || ['application']).map(key => ({ application: 'VINote 企业应用', callback: '授权回调', organization: '公司绑定', documents: '云文档地址', encryption: '授权存储配置' } as Record<string, string>)[key] || '服务配置').join('、')}。</Text><PrimaryButton secondary title="重新检查接入" loading={busy} onPress={() => void load()} /></View> : null}
        <View
          style={section}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.primary, fontSize: 17, fontWeight: '700' }}>{value?.name?.slice(0, 1) || '飞'}</Text></View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.noteTitle}>{!value ? '连接状态尚未读取' : verificationUnavailable ? value.name || '飞书账号' : value.connected ? value.name : '连接你的飞书账号'}</Text>
                <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: value?.connected && !value?.expired && !verificationUnavailable ? '#ECFDF5' : value?.expired ? '#FEF2F2' : colors.primarySoft }}>
                  <Text accessibilityLiveRegion="polite" style={{ fontSize: 11, fontWeight: '600', color: value?.connected && !value?.expired && !verificationUnavailable ? colors.success : value?.expired ? colors.danger : colors.primary }}>
                    {!value ? '读取中' : !value.configured ? '服务未就绪' : verificationUnavailable ? '连接暂时无法核验' : value.expired ? '需重新授权' : value.connected ? '已连接' : authExpired ? '链接已过期' : authUrl ? '等待授权' : '未连接'}
                  </Text>
                </View>
              </View>
              <Text style={styles.subtitle}>{value?.connected && !value?.expired && !verificationUnavailable ? '已随账号同步，桌面端与手机端通用' : '连接后可将会议纪要发布到飞书文档并发送通知'}</Text>
            </View>
            {value?.connected && !verificationUnavailable && (
              <Pressable accessibilityRole="button" accessibilityLabel="管理连接" accessibilityState={{ expanded: connectionExpanded }} onPress={() => setConnectionExpanded(current => !current)} style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.canvas, justifyContent: 'center' }}>
                <Text style={[styles.subtitle, { color: colors.ink, fontWeight: '500' }]}>{connectionExpanded ? '收起' : '管理'}</Text>
              </Pressable>
            )}
          </View>
          {value?.expired && !verificationUnavailable ? (
            <Text style={{ color: colors.danger }}>
              授权已过期，请重新连接后恢复交付。
            </Text>
          ) : null}
          {value && (!value.connected || verificationUnavailable || connectionExpanded) && <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          {value?.connected ? <PrimaryButton
            tertiary title="断开连接" disabled={busy}
            style={{ minHeight: 44, paddingHorizontal: 14 }}
            onPress={() => Alert.alert('断开飞书？', '停止后续交付，已创建文档继续保留。', [
              { text: '取消' },
              { text: '断开', onPress: async () => {
                setBusy(true)
                try { await feishuApi('/connection', { method: 'DELETE' }); await load(false) }
                catch (cause) { setError((cause as Error).message) }
                finally { setBusy(false) }
              } },
            ])}
          /> : null}
          <PrimaryButton
            style={{ alignSelf: 'flex-end', minHeight: 44, paddingHorizontal: 14 }}
            secondary={!!value?.connected}
            title={verificationUnavailable ? '重新核验飞书连接' : authExpired ? '重新生成授权' : value?.connected ? '重新连接飞书' : '连接飞书'}
            loading={busy}
            disabled={!value?.configured}
            onPress={async () => {
              if (verificationUnavailable) { await load(); return }
              setBusy(true)
              setError('')
              setSaveFailed(false)
              try {
                const auth = await feishuApi<FeishuAuthorization>('/authorize', {
                  method: 'POST',
                })
                setAuthUrl(auth.url)
                setAuthorization(auth)
                setAuthExpired(false)
                await Linking.openURL(auth.url)
              } catch (cause) {
                setError((cause as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          />
          </View>}
          {verificationUnavailable && <Text accessibilityLiveRegion="polite" style={styles.subtitle}>{feishuVerificationMessage}</Text>}
          {authUrl ? (
            <>
              {authorization?.qr_data_url && !authExpired ? <Image source={{ uri: authorization.qr_data_url }} style={{ width: 152, height: 152, alignSelf: 'center' }} accessibilityLabel="飞书授权二维码" /> : null}
              <Text style={styles.subtitle}>
                {authExpired ? '授权链接已过期，请重新生成。' : '扫码或在浏览器、飞书中完成授权后，回到这里核验。链接有效期 10 分钟。'}
              </Text>
              <PrimaryButton
                secondary
                title="继续授权"
                disabled={authExpired}
                onPress={() => {
                  void Linking.openURL(authUrl).catch(cause =>
                    setError(cause.message),
                  )
                }}
              />
              <PrimaryButton
                secondary
                title="我已完成授权"
                disabled={busy || authExpired}
                onPress={() => void load()}
              />
            </>
          ) : null}
        </View>
        {value && <View
          style={section}
        >
          <FeishuDestinationPicker value={value?.destination_config || { kind: 'personal' }} resolvedLabel={destinationLabel} disabled={!!disabled} showCheck={(value?.destination_config?.kind || 'personal') !== 'personal'} onChange={destination_config => { setDestinationLabel(''); change({ destination_config, permission_policy: destination_config.kind === 'personal' ? 'private' : 'inherit' }) }} />
        </View>}
        {value && <View
          style={section}
        >
          <Text style={styles.noteTitle}>机器人通知</Text>
          {disabled && <Text style={styles.subtitle}>{busy ? '正在更新飞书状态…' : verificationUnavailable ? '暂时无法核验飞书连接，请检查网络后重试。' : value?.expired ? '重新连接飞书后可修改通知对象。' : '连接飞书后可修改通知对象。'}</Text>}
          <SettingsCheckbox label="发给我本人" disabled={!!disabled} checked={value?.notify_self ?? true} onChange={checked => change({ notify_self: checked })} />
          <SettingsCheckbox label="发给指定群" disabled={!!disabled} checked={!!value?.groups.length} onChange={checked => checked ? setGroupPicker(true) : change({ groups: [] })} />
          {!!value?.groups.length && <Pressable accessibilityRole="button" accessibilityLabel="选择通知群" disabled={!!disabled} onPress={() => setGroupPicker(true)} style={{ minHeight: 46, borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: colors.surfaceHover, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: disabled ? 0.45 : 1 }}>
            <Text style={[styles.noteBody, { flex: 1 }]} numberOfLines={1}>{value?.groups.length ? value.groups.map(id => groups.find(group => group.chat_id === id)?.name || '已选群').join('、') : '选择通知群'}</Text><WorkspaceIcon name="chevron" muted />
          </Pressable>}
          {!!value?.groups.length && <Text style={styles.subtitle}>
            仅显示你和机器人共同加入的群；交付时校验文档阅读权限。
          </Text>}
          {groupError && !/^aborted$/i.test(groupError.trim()) ? <PrimaryButton tertiary style={{ alignSelf: 'flex-start' }} title="刷新群列表" disabled={!!disabled} loading={busy} onPress={() => void refreshGroups()} /> : null}
          {groupError && !/^aborted$/i.test(groupError.trim()) ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{groupError}，已选群继续保留，请重试刷新。</Text> : null}
        </View>}
        <FeishuApplicationSetup onChanged={() => void load(false)} />
      </ScrollView>
      {dirty && <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 12,
          gap: 10,
          borderTopWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.card,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { flex: 1 }]}>
          {saveFailed ? '保存失败，请重试保存。' : error && dirty ? '操作未完成，未保存修改仍保留。' : message || '有未保存的修改'}
        </Text>
        <PrimaryButton
          style={{ minHeight: 42, paddingHorizontal: 18, borderRadius: 10 }}
          title={saveFailed ? '重试保存' : '保存设置'}
          loading={busy}
          disabled={!!disabled || !dirty}
          onPress={async () => {
            if (!value) return
            setBusy(true)
            setError('')
            setSaveFailed(false)
            try {
              const scope = draftScope.current
              const owner = await readAccountId()
              if (!owner) throw new Error('请重新登录')
              if (!scope || scope.owner !== owner || scope.epoch !== identityEpoch()) throw new Error('账号已切换，请重新打开飞书设置')
              const dest = value.destination_config || { kind: 'personal' as const }
              const policy = value.permission_policy || (dest.kind === 'personal' ? 'private' : 'inherit')
              const prefs = { notify_self: value.notify_self, groups: value.groups, destination_config: dest, permission_policy: policy }
              if (value.connected && !value.expired && !verificationUnavailable) {
                await feishuApi<FeishuStatus>('/preferences', {
                  method: 'PUT',
                  body: JSON.stringify({
                    ...prefs,
                    auto_publish: false,
                    ...(dest.kind !== 'wiki' ? { group_meeting_versions: false } : {}),
                  }),
                }, owner)
              }
              await saveFeishuLocalPreferences(owner, prefs)
              savedPrefsRef.current = prefsSnapshot(value)
              setLocalDefaults(false)
              setDirty(false)
              setMessage('设置已保存并同步到账号')
            } catch (cause) {
              setSaveFailed(true)
              setError((cause as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        />
      </View>}
      <BottomActionSheet
        visible={groupPicker}
        title="选择通知群"
        onClose={() => { if (!busy) setGroupPicker(false) }}
      >
        <TextInput
          accessibilityLabel="搜索群"
          placeholder="搜索机器人已加入的群"
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          editable={!disabled}
        />
        {groups
          .filter(group => group.name.toLowerCase().includes(query.trim().toLowerCase()))
          .map(group => (
            <Pressable
              key={group.chat_id}
              accessibilityRole="checkbox"
              accessibilityState={{
                checked: value?.groups.includes(group.chat_id),
                disabled: !!disabled,
              }}
              disabled={!!disabled}
              onPress={() =>
                change({
                  groups: value?.groups.includes(group.chat_id)
                    ? value.groups.filter(id => id !== group.chat_id)
                    : [...(value?.groups || []), group.chat_id],
                })
              }
              style={{
                minHeight: 48,
                flexDirection: 'row',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <Text style={styles.noteBody}>
                {value?.groups.includes(group.chat_id) ? '☑' : '□'} {group.name}
              </Text>
            </Pressable>
          ))}
        {groupError ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{groupError}，已选群继续保留，请重试刷新。</Text> : null}
        {!groupError && !groups.filter(group => group.name.toLowerCase().includes(query.trim().toLowerCase())).length ? (
          <Text style={styles.subtitle}>
            {query
              ? '没有匹配的群，请调整关键词。'
              : '没有可用群。把机器人加入目标群后，刷新群列表。'}
          </Text>
        ) : null}
        <Text style={styles.subtitle}>
          可同时选择多个群，点完成后仍需保存设置。
        </Text>
        <PrimaryButton secondary title="刷新群列表" loading={busy} disabled={!!disabled} onPress={() => void refreshGroups()} />
        <PrimaryButton title="完成选择" disabled={busy} onPress={() => setGroupPicker(false)} />
      </BottomActionSheet>
    </View>
  )
}
