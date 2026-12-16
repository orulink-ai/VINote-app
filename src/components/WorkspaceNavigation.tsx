import { Text } from './AppText'
import React from 'react'
import { Pressable, View } from 'react-native'
import { colors, fontFamily } from '../design-system/theme'
import { WorkspaceIcon } from './WorkspaceIcon'

/**
 * Apple Voice Memos × Feishu Minutes docked bottom bar:
 * 会议 | Concentric Red Record Ring | 笔记 — zero floating overlap.
 */
export function WorkspaceNavigation({
  selected,
  onNavigate,
  onRecord,
}: {
  selected: 'meetings' | 'notes'
  onNavigate: (destination: 'meetings' | 'notes') => void
  onRecord?: () => void
}) {
  const renderTab = (destination: 'meetings' | 'notes', label: string, icon: 'record' | 'content') => {
    const active = selected === destination
    return (
      <Pressable
        key={destination}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={() => onNavigate(destination)}
        style={({ pressed }) => ({
          flex: 1,
          height: 54,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          opacity: pressed ? 0.65 : 1,
        })}
      >
        <WorkspaceIcon name={icon} color={active ? colors.primary : colors.subtle} />
        <Text
          style={{
            fontSize: 11,
            fontFamily,
            lineHeight: 14,
            color: active ? colors.primary : colors.subtle,
            fontWeight: active ? '600' : '500',
          }}
        >
          {label}
        </Text>
      </Pressable>
    )
  }

  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        height: 68,
        paddingHorizontal: 18,
        paddingBottom: 4,
        backgroundColor: colors.glassSurface,
        borderTopWidth: 0.5,
        borderTopColor: colors.line,
      }}
    >
      {renderTab('meetings', '会议', 'record')}
      {onRecord ? (
        <View style={{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="录制会议"
            onPress={onRecord}
            style={({ pressed }) => ({
              width: 52,
              height: 52,
              borderRadius: 26,
              borderWidth: 2.5,
              borderColor: colors.isDark ? 'rgba(255,255,255,0.22)' : 'rgba(31,35,41,0.14)',
              padding: 4,
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ scale: pressed ? 0.91 : 1 }],
            })}
          >
            <View
              style={{
                width: '100%',
                height: '100%',
                borderRadius: 20,
                backgroundColor: colors.danger,
                shadowColor: colors.danger,
                shadowOpacity: 0.32,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 2 },
                elevation: 4,
              }}
            />
          </Pressable>
        </View>
      ) : null}
      {renderTab('notes', '笔记', 'content')}
    </View>
  )
}
