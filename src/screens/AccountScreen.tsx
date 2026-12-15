import { Text } from '../components/AppText'
import React, { useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, View } from 'react-native'
import { colors, styles } from '../design-system/theme'
import { ScreenHeader } from '../components/ScreenHeader'
import { BrandMark } from '../components/BrandMark'
import { AndroidUpdateInstall } from '../components/AndroidUpdateInstall'
import { readSession } from '../lib/storage'
import { listDeviceSessions, revokeDeviceSession, type DeviceSessionItem } from '../lib/auth'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[styles.eyebrow, { fontSize: 12, paddingHorizontal: 6 }]}>
        {title}
      </Text>
      <View style={[styles.card, { padding: 8, gap: 2 }]}>{children}</View>
    </View>
  )
}

function Row({
  title,
  detail,
  onPress,
  expanded,
}: {
  title: string
  detail?: string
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
        minHeight: 54,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: pressed ? colors.surfaceHover : 'transparent',
      })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.noteTitle}>{title}</Text>
        {!!detail && <Text style={[styles.subtitle, { fontSize: 12 }]}>{detail}</Text>}
      </View>
      <Text style={{ fontSize: 16, color: colors.subtle }}>{expanded ? '−' : '›'}</Text>
    </Pressable>
  )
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

  useEffect(() => {
    let active = true
    void readSession()
      .then(session => {
        if (active) setEmail(session?.user.email || '当前账号')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const toggleDevices = () => {
    const next = !devicesOpen
    setDevicesOpen(next)
    if (next && devices.length === 0) {
      setDevicesBusy(true)
      void listDeviceSessions()
        .then(items => setDevices(items.filter(s => !s.revokedAt)))
        .finally(() => setDevicesBusy(false))
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="账号" onBack={onBack} backLabel="返回" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }]}>
          <BrandMark size={44} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={2} style={[styles.noteTitle, { fontSize: 16 }]}>
              {email}
            </Text>
            <Text style={styles.subtitle}>个人空间</Text>
          </View>
        </View>

        <Section title="偏好与服务">
          <Row title="转写与总结" detail="模型与识别引擎" onPress={onModels} />
          <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 12 }} />
          <Row title="飞书" detail="文档发布与通知" onPress={onConnections} />
          <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 12 }} />
          <Row title="外观" detail="暖白纸感、暗夜旗舰或跟随系统" onPress={onAppearance} />
          <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 12 }} />
          <Row title="存储与回收站" detail="本机空间与已删除内容" onPress={onData || onSettings || onRecordings} />
        </Section>

        <Section title="安全与活动">
          <Row
            title="已登录设备"
            detail={devices.length > 0 ? `${devices.length} 台设备在线，可一键下线` : '查看当前账号绑定的电脑与手机'}
            expanded={devicesOpen}
            onPress={toggleDevices}
          />
          {devicesOpen && (
            <View style={{ paddingHorizontal: 12, paddingBottom: 10, gap: 8 }}>
              {devicesBusy ? (
                <Text style={styles.subtitle}>正在加载设备列表…</Text>
              ) : devices.length === 0 ? (
                <Text style={styles.subtitle}>仅当前设备在线</Text>
              ) : (
                devices.map(item => (
                  <View
                    key={item.sessionId}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 8,
                      borderTopWidth: 1,
                      borderTopColor: colors.line,
                    }}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.noteTitle}>
                        {item.deviceName}{item.current ? ' · 当前设备' : ''}
                      </Text>
                      <Text style={[styles.subtitle, { fontSize: 11 }]}>
                        {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
                      </Text>
                    </View>
                    {!item.current && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          void revokeDeviceSession(item.sessionId).then(ok => {
                            if (ok) setDevices(prev => prev.filter(d => d.sessionId !== item.sessionId))
                          })
                        }}
                        style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.dangerSoft }}
                      >
                        <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>下线</Text>
                      </Pressable>
                    )}
                  </View>
                ))
              )}
            </View>
          )}
          <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 12 }} />
          <Row title="处理记录" detail="查看内容生成与发布状态" onPress={onTasks} />
        </Section>

        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={[styles.eyebrow, { fontSize: 12, paddingHorizontal: 6 }]}>
            版本与更新
          </Text>
          <AndroidUpdateInstall />
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Alert.alert('退出当前账号？', '本机资料保留，重新登录同一账号即可继续使用。', [
              { text: '取消', style: 'cancel' },
              { text: '退出', onPress: onSignOut },
            ])
          }
          style={({ pressed }) => [
            styles.card,
            {
              minHeight: 52,
              paddingVertical: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.dangerSoft : colors.card,
            },
          ]}
        >
          <Text style={{ color: colors.danger, fontWeight: '600', fontSize: 14 }}>退出登录</Text>
        </Pressable>
      </ScrollView>
    </View>
  )
}
