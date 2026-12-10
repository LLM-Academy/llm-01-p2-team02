import type { ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppWidth, Brand } from '@/constants/brand';

/** 모바일 앱처럼 보이게 하는 틀. 화면이 넓으면(PC) 가운데에 폰 폭(430px)으로 고정하고 양옆을 회색으로 둔다. */
export function MobileFrame({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  const framed = Platform.OS === 'web' && width > AppWidth + 40;

  return (
    <View style={styles.outer}>
      <View style={[styles.inner, framed && styles.framed]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: Brand.bg2 },
  inner: { flex: 1, width: '100%', maxWidth: AppWidth, backgroundColor: Brand.bg },
  framed: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: Brand.line },
});
