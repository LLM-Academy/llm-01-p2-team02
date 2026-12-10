import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PlaceholderScreen } from '@/components/placeholder-screen';
import { Brand } from '@/constants/brand';

const SAMPLE = { name: '삼삼진국밥&포차', address: '대전 서구 갈마로147번길45-18, 1층 102호 (갈마동)' };

export default function Home() {
  return (
    <PlaceholderScreen
      title="홈 · 요약 대시보드"
      description="이번 달 결제액, 온통대전 사용액, 받은·놓친 캐시백, 한도 잔여를 보여 주는 첫 화면입니다."
      backend={['월별 요약 집계(SQL 함수)', '사용자 유형별 캐시백률 · 월 한도 계산']}>
      <View style={styles.links}>
        <Text style={styles.linksTitle}>다른 화면</Text>
        <Link href="/compare" style={styles.link}>혜택 비교</Link>
        <Link href="/benefits" style={styles.link}>혜택 · 한도 관리</Link>
        <Link href="/notifications" style={styles.link}>맞춤 알림</Link>
        <Link href="/report" style={styles.link}>월간 소비 리포트</Link>
        <Link
          href={{ pathname: '/merchant', params: SAMPLE }}
          style={[styles.link, styles.demo]}>
          가게 상세 샘플 (지도 보기 버튼 테스트)
        </Link>
      </View>
    </PlaceholderScreen>
  );
}

const styles = StyleSheet.create({
  links: { gap: 4, marginTop: 8 },
  linksTitle: { fontSize: 14, fontWeight: '700', color: Brand.text2, marginBottom: 4 },
  link: { fontSize: 16, color: Brand.text, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Brand.line },
  demo: { color: Brand.primaryDark, fontWeight: '600' },
});
