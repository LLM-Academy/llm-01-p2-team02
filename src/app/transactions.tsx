import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Transactions() {
  return (
    <PlaceholderScreen
      title="결제 내역"
      description="결제 내역 조회·검색·카테고리 수정, CSV·엑셀 업로드(자동 분류·중복 감지)를 하는 화면입니다."
      backend={['결제 내역 조회·수정(transactions)', '업로드 파싱·자동 분류·중복 감지', '페르소나 예시 결제내역(sample_transactions)']}
    />
  );
}
