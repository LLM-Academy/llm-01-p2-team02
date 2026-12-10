import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { openInMap } from '@/lib/map-link';

type Props = { name: string; address: string };

/** 가게 상세의 '길찾기' / '지도 보기' 버튼. 둘 다 '가맹점명 + 주소' 검색 결과 지도로 연결한다. */
export function MerchantMapButtons({ name, address }: Props) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  const open = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await openInMap(name, address);
    setBusy(false);
    if (!ok) Alert.alert('지도를 열 수 없어요', '네이버 지도 또는 카카오맵을 열 수 없어요. 잠시 후 다시 시도해 주세요.');
  };

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name} 길찾기`}
        onPress={open}
        style={[styles.btn, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText type="smallBold">길찾기</ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name} 지도 보기`}
        onPress={open}
        style={[styles.btn, styles.primary]}>
        <ThemedText type="smallBold" style={styles.primaryText}>
          지도 보기
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two },
  btn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: '#03C75A' },
  primaryText: { color: '#ffffff' },
});
