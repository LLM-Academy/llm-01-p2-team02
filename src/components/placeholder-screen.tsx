import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';

type Props = {
  title: string;
  description: string;
  /** 이 화면이 실제로 동작하려면 필요한 백엔드 */
  backend?: string[];
  children?: ReactNode;
};

/** 시안 화면이 들어오기 전까지 자리를 잡아 두는 화면. 프론트엔드가 올라오면 화면 내용만 교체한다. */
export function PlaceholderScreen({ title, description, backend, children }: Props) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.desc}>{description}</Text>
        {backend && backend.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>필요한 백엔드</Text>
            {backend.map((b) => (
              <Text key={b} style={styles.item}>
                · {b}
              </Text>
            ))}
          </View>
        )}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.bg },
  body: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: '700', color: Brand.text },
  desc: { fontSize: 15, lineHeight: 22, color: Brand.text2 },
  card: { backgroundColor: Brand.bg2, borderRadius: 14, padding: 16, gap: 6 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: Brand.primaryDark },
  item: { fontSize: 14, lineHeight: 20, color: Brand.text },
});
