import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Suspense } from "react";
import "./globals.css";
import "./mockup.css";
import { AppProvider } from "@/lib/appState";
import { ChatFab } from "@/components/ChatFab";
import { Overlays } from "@/components/Sheet";

const title = "챙겼슈?";
const description = "결제 내역을 분석해 캐시백을 더 받을 수 있는 온통대전 가맹점을 추천합니다.";
export const metadata: Metadata = {
  title, description,
  applicationName: title,
  icons: { icon: "/icon-192.png", apple: "/apple-icon.png" },
  // 아이폰 홈 화면에 추가했을 때 주소창 없이 열려요
  appleWebApp: { capable: true, title, statusBarStyle: "default" },
  // 카카오톡 같은 곳에 주소를 보내면 나오는 미리보기(그림은 opengraph-image.png)
  openGraph: { title, description, siteName: title, type: "website", locale: "ko_KR" },
  // 팀이 나눈 주소로만 들어오게 검색에는 안 나오게 해요
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FFFFFF", interactiveWidget: "resizes-content" };

// Microsoft Clarity 프로젝트 ID. 값이 없으면(로컬 개발 등) Clarity를 켜지 않아요
const clarityId = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <head>
        {/* 시안과 같은 글꼴(Pretendard) */}
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body>
        <AppProvider>
          <main className="stage">
            <div className="device">
              <div className="dvb">{children}</div>
              {/* 지금 주소를 읽는 버튼이라, 혜택 비교처럼 주소가 그때그때 다른 화면에서는 Suspense가 필요해요 */}
              <Suspense><ChatFab /></Suspense>
              <Overlays />
            </div>
          </main>
        </AppProvider>
        {clarityId && (
          <Script id="ms-clarity" strategy="afterInteractive">
            {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(clarityId)});`}
          </Script>
        )}
      </body>
    </html>
  );
}
