import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Report() {
  return (
    <PlaceholderScreen
      title="월간 소비 리포트"
      description="지난달 소비와 캐시백 현황을 요약한 리포트 화면입니다."
      backend={['월간 집계(SQL 함수)', '요약 문구(선택: LLM)']}
    />
  );
}
