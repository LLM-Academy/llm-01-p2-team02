import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Compare() {
  return (
    <PlaceholderScreen
      title="혜택 비교"
      description="놓친 캐시백과 같은 종류의 주변 대체 가맹점, 예상 캐시백을 비교하는 화면입니다."
      backend={['recommend_alternatives 함수(같은 동 → 같은 구, 프랜차이즈 뒤로)', '예상 캐시백 계산(사용자 유형·착한가격업소)']}
    />
  );
}
