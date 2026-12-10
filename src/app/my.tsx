import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function My() {
  return (
    <PlaceholderScreen
      title="마이페이지"
      description="지역·사용자 유형 설정, 연결 관리, 이용 기록, 고객센터를 모아 둔 화면입니다."
      backend={['프로필 수정(profiles)', '기관 연결 상태(user_connections)', '이용 기록 조회']}
    />
  );
}
