import Link from 'next/link';

import { PlaceholderScreen } from '@/components/placeholder-screen';

const SAMPLE = { name: '삼삼진국밥&포차', address: '대전 서구 갈마로147번길45-18, 1층 102호 (갈마동)', lat: '36.3418', lng: '127.3763', dong: '갈마동' };

export default function Home() {
  const demo = `/merchant?${new URLSearchParams(SAMPLE).toString()}`;
  return (
    <PlaceholderScreen
      title="홈 · 요약 대시보드"
      description="이번 달 결제액, 온통대전 사용액, 받은·놓친 캐시백, 한도 잔여를 보여 주는 첫 화면입니다."
      backend={['월별 요약 집계(SQL 함수)', '사용자 유형별 캐시백률 · 월 한도 계산']}>
      <div className="links">
        <h2>다른 화면</h2>
        <Link href="/compare">혜택 비교</Link>
        <Link href="/benefits">혜택 · 한도 관리</Link>
        <Link href="/notifications">맞춤 알림</Link>
        <Link href="/report">월간 소비 리포트</Link>
        <Link href={demo} className="demo">가게 상세 샘플 (지도 보기 버튼 테스트)</Link>
      </div>
    </PlaceholderScreen>
  );
}
