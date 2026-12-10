import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Notifications() {
  return (
    <PlaceholderScreen
      title="맞춤 알림"
      description="놓친 캐시백, 월 안내, 근처 추천, 월간 리포트 알림을 모아 보여 주는 화면입니다."
      backend={['알림 테이블(신규)', '알림 생성 스케줄 작업', '읽음 처리']}
    />
  );
}
