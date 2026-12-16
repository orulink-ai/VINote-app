import { Text } from '../components/AppText'
import React, { useEffect, useState } from 'react'
import { Alert, LayoutAnimation, Platform, Pressable, ScrollView, UIManager, View } from 'react-native'
import { colors, getAppearanceMode, setAppearanceMode, styles, type AppearanceMode } from '../design-system/theme'
import { ScreenHeader } from '../components/ScreenHeader'
import { AndroidUpdateInstall } from '../components/AndroidUpdateInstall'
import { readSession } from '../lib/storage'
import { listDeviceSessions, revokeDeviceSession, type DeviceSessionItem } from '../lib/auth'

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true)
}

const THEME_LABELS: Record<AppearanceMode, string> = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 7 }}>
      <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: '600', color: colors.subtle, paddingHorizontal: 6 }}>
        {title}
      </Text>
      <View style={{ backgroundColor: colors.card, borderRadius: 16, overflow: 'hidden' }}>{children}</View>
    </View>
  )
}

function Row({
  badge,
  title,
  value,
  valueColor,
  onPress,
  expanded,
}: {
  badge: string
  title: string
  value?: string
  valueColor?: string
  onPress: () => void
  expanded?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        backgroundColor: pressed ? colors.canvasSoft : 'transparent',
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: colors.primary }}>{badge}</Text>
        </View>
        <Text style={{ fontSize: 14.5, fontWeight: '500', color: colors.ink }}>{title}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {!!value && (
          <Text style={{ fontSize: 13, color: valueColor || colors.subtle, fontWeight: valueColor ? '600' : '400' }}>
            {value}
          </Text>
        )}
        <Text style={{ fontSize: 16, color: colors.subtle }}>{expanded ? '−' : '›'}</Text>
      </View>
    </Pressable>
  )
}

function Divider() {
  return <View style={{ height: 0.5, backgroundColor: colors.line, marginLeft: 55 }} />
}

export function AccountScreen({
  onAppearance,
  onModels,
  onRecordings,
  onConnections,
  onTasks,
  onData,
  onSignOut,
  onSettings,
  onBack,
}: {
  onAppearance: () => void
  onModels: () => void
  onRecordings: () => void
  onConnections: () => void
  onTasks: () => void
  onData?: () => void
  onSignOut: () => void
  onSettings?: () => void
  onBack?: () => void
}) {
  const [email, setEmail] = useState('当前账号')
  const [devicesOpen, setDevicesOpen] = useState(false)
  const [devices, setDevices] = useState<DeviceSessionItem[]>([])
  const [devicesBusy, setDevicesBusy] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const [themeMode, setThemeMode] = useState<AppearanceMode>(getAppearanceMode)

  useEffect(() => {
    let active = true
    void readSession()
      .then(session => {
        if (active) setEmail(session?.user.email || '当前账号')
      })
      .catch(() => {})
    return () => { active = false }
  }, [])

  const toggleDevices = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    const next = !devicesOpen
    setDevicesOpen(next)
    if (next && devices.length === 0) {
      setDevicesBusy(true)
      void listDeviceSessions()
        .then(items => setDevices(items.filter(s => !s.revokedAt)))
        .finally(() => setDevicesBusy(false))
    }
  }

  const toggleTheme = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    setThemeOpen(prev => !prev)
  }

  const pickTheme = (next: AppearanceMode) => {
    setThemeMode(next)
    void setAppearanceMode(next)
  }

  const avatarChar = (email.trim()[0] || 'V').toUpperCase()

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvasSoft }]}>
      <ScreenHeader title="我的" onBack={onBack} backLabel="返回" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 36, gap: 16 }}>
        {/* Profile + Inline Expandable Logged-in Devices */}
        <View style={{ backgroundColor: colors.card, borderRadius: 16, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: colors.primary }}>{avatarChar}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={{ fontSize: 16.5, fontWeight: '700', color: colors.ink }}>{email}</Text>
              <Text style={{ fontSize: 12.5, color: colors.subtle }}>个人工作空间</Text>
            </View>
            <View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 7, backgroundColor: colors.successSoft }}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: colors.success }}>云端已同步</Text>
            </View>
          </View>
          <View style={{ height: 0.5, backgroundColor: colors.line }} />
          <Row
            badge="设"
            title="已登录设备"
            value={devices.length > 0 ? `${devices.length} 台设备` : '查看'}
            expanded={devicesOpen}
            onPress={toggleDevices}
          />
          {devicesOpen && (
            <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 6 }}>
              {devicesBusy ? (
                <Text style={[styles.subtitle, { paddingHorizontal: 6 }]}>正在加载设备列表…</Text>
              ) : devices.length === 0 ? (
                <Text style={[styles.subtitle, { paddingHorizontal: 6 }]}>仅当前设备在线</Text>
              ) : (
                devices.map(item => (
                  <View
                    key={item.sessionId}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderRadius: 10,
                      backgroundColor: item.current ? colors.primarySoft : colors.canvasSoft,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: item.current ? '600' : '500', color: item.current ? colors.primary : colors.ink }}>
                        {item.deviceName}{item.current ? '（当前）' : ''}
                      </Text>
                      {!!item.createdAt && (
                        <Text style={{ fontSize: 11, color: colors.subtle }}>
                          {new Date(item.createdAt).toLocaleString()}
                        </Text>
                      )}
                    </View>
                    {!item.current ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          void revokeDeviceSession(item.sessionId).then(ok => {
                            if (ok) setDevices(prev => prev.filter(d => d.sessionId !== item.sessionId))
                          })
                        }}
                        style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: colors.dangerSoft }}
                      >
                        <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>下线</Text>
                      </Pressable>
                    ) : (
                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.primary }}>在线</Text>
                    )}
                  </View>
                ))
              )}
            </View>
          )}
        </View>

        <Section title="工作流与模型">
          <Row badge="飞" title="飞书连接与同步" value="配置" onPress={onConnections} />
          <Divider />
          <Row badge="模" title="默认转写与总结模型" onPress={onModels} />
          <Divider />
          <Row badge="记" title="处理记录" onPress={onTasks} />
        </Section>

        <Section title="偏好与存储">
          <Row badge="色" title="外观主题" value={THEME_LABELS[themeMode]} expanded={themeOpen} onPress={toggleTheme} />
          {themeOpen && (
            <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 4 }}>
              {(['system', 'light', 'dark'] as const).map(opt => {
                const active = themeMode === opt
                return (
                  <Pressable
                    key={opt}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => pickTheme(opt)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      borderRadius: 10,
                      backgroundColor: active ? colors.primarySoft : 'transparent',
                    }}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: active ? '600' : '400', color: active ? colors.primary : colors.ink }}>
                      {THEME_LABELS[opt]}
                    </Text>
                    {active ? <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primary }}>✓</Text> : null}
                  </Pressable>
                )
              })}
            </View>
          )}
          <Divider />
          <Row badge="存" title="存储与回收站" onPress={onData || onSettings || onRecordings} />
        </Section>

        <View style={{ gap: 7 }}>
          <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: '600', color: colors.subtle, paddingHorizontal: 6 }}>
            版本与更新
          </Text>
          <AndroidUpdateInstall />
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Alert.alert('退出当前账号？', '本机资料保留，重新登录同一账号即可继续使用。', [
              { text: '取消', style: 'cancel' },
              { text: '退出', style: 'destructive', onPress: onSignOut },
            ])
          }
          style={({ pressed }) => ({
            minHeight: 50,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? colors.dangerSoft : colors.card,
          })}
        >
          <Text style={{ color: colors.danger, fontWeight: '600', fontSize: 14.5 }}>退出登录</Text>
        </Pressable>
      </ScrollView>
    </View>
  )
}
