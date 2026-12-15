import React from 'react'
import { Image, View } from 'react-native'

const appIconSource = require('../assets/app-icon.png')

/**
 * Renders the sculpted VINote squircle icon consistently across Login, Account, and Splash surfaces.
 */
export function BrandMark({ size = 48 }: { size?: number }) {
  const radius = Math.round(size * 0.24)
  return (
    <View
      accessibilityLabel="VINote"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: 'hidden',
        shadowColor: '#0B1222',
        shadowOpacity: 0.2,
        shadowRadius: Math.max(4, Math.round(size * 0.16)),
        shadowOffset: { width: 0, height: 3 },
        elevation: 3,
      }}
    >
      <Image
        source={appIconSource}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
      />
    </View>
  )
}
