import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Analysis() {
  return (
    <PlaceholderScreen
      title="소비 분석"
      description="월별·카테고리별 지출과 온통대전 사용 비율을 보여 주는 화면입니다."
      backend={['월별·카테고리별 집계(SQL 함수)', '온통대전 사용량 비율']}
    />
  );
}
