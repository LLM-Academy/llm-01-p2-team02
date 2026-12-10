import { Tabs } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ColorValue, Text } from 'react-native';

import { MobileFrame } from '@/components/mobile-frame';
import { Brand } from '@/constants/brand';

const icon = (glyph: string) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return <Text style={{ fontSize: 20, color }}>{glyph}</Text>;
  };

/** 하단 탭 5개(시안과 동일): 홈 · 소비 분석 · AI 비서 · 결제 내역 · 마이. 나머지 화면은 탭에서 숨기고 링크로 이동한다. */
export default function RootLayout() {
  return (
    <MobileFrame>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: Brand.primary,
          tabBarInactiveTintColor: Brand.text3,
          tabBarStyle: { borderTopColor: Brand.line, backgroundColor: Brand.bg },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}>
        <Tabs.Screen name="index" options={{ title: '홈', tabBarIcon: icon('🏠') }} />
        <Tabs.Screen name="analysis" options={{ title: '소비 분석', tabBarIcon: icon('📊') }} />
        <Tabs.Screen name="assistant" options={{ title: 'AI 비서', tabBarIcon: icon('💬') }} />
        <Tabs.Screen name="transactions" options={{ title: '결제 내역', tabBarIcon: icon('🧾') }} />
        <Tabs.Screen name="my" options={{ title: '마이', tabBarIcon: icon('👤') }} />

        {/* 탭에는 보이지 않는 화면 */}
        <Tabs.Screen name="compare" options={{ href: null }} />
        <Tabs.Screen name="benefits" options={{ href: null }} />
        <Tabs.Screen name="notifications" options={{ href: null }} />
        <Tabs.Screen name="report" options={{ href: null }} />
        <Tabs.Screen name="merchant" options={{ href: null }} />
      </Tabs>
    </MobileFrame>
  );
}
