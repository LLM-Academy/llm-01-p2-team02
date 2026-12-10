import { PlaceholderScreen } from '@/components/placeholder-screen';

export default function Assistant() {
  return (
    <PlaceholderScreen
      title="AI 비서"
      description="소비·혜택·가맹점 추천을 대화로 물어보는 챗봇 화면입니다."
      backend={['챗봇 Edge Function(Claude API)', '답변 근거 조회(가맹점·한도·정책)', '대화 저장(chat_messages)']}
    />
  );
}
