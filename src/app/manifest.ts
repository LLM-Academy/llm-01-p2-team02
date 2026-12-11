import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '챙겼슈?',
    short_name: '챙겼슈?',
    description: '대전 지역화폐(온통대전) 소비 관리·가맹점 추천 서비스',
    lang: 'ko',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#FF6B00',
    icons: [{ src: '/icons/icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
  };
}
