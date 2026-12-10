import { useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MerchantMapButtons } from '@/components/merchant-map-buttons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

/** 가게 상세(임시). 목록 화면이 생기면 /merchant?name=...&address=... 로 이동시키면 된다. */
export default function MerchantScreen() {
  const { name = '', address = '' } = useLocalSearchParams<{ name?: string; address?: string }>();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safe}>
        <ThemedText type="subtitle">{name}</ThemedText>
        <ThemedText themeColor="textSecondary">{address}</ThemedText>
        <MerchantMapButtons name={name} address={address} />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safe: { flex: 1, padding: Spacing.four, gap: Spacing.three },
});
