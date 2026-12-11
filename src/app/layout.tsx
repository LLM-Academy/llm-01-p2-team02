import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { AuthBootstrap } from '@/components/auth-bootstrap';
import { MobileFrame } from '@/components/mobile-frame';
import { TabBar } from '@/components/tab-bar';

import './globals.css';

export const metadata: Metadata = {
  title: '챙겼슈?',
  description: '대전 지역화폐(온통대전) 소비 관리·가맹점 추천 서비스',
  appleWebApp: { capable: true, title: '챙겼슈?' },
  icons: { apple: '/icons/icon-1024.png' },
};

export const viewport: Viewport = {
  themeColor: '#FF6B00',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <AuthBootstrap />
        <MobileFrame>
          <main className="screen">{children}</main>
          <TabBar />
        </MobileFrame>
      </body>
    </html>
  );
}
