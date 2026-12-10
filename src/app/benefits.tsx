import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Benefits() {
  return (
    <PlaceholderScreen
      title="혜택 · 한도 관리"
      description="월 캐시백 한도, 사용액, 잔여와 적용 중인 캐시백 혜택을 보여 주는 화면입니다."
      backend={['캐시백 정책(cashback_policies)', '월 한도·잔여 계산']}
    />
  );
}
