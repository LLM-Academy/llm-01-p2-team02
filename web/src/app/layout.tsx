import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./mockup.css";
import { AppProvider } from "@/lib/appState";
import { Overlays } from "@/components/Sheet";

export const metadata: Metadata = {
  title: "챙겼슈? (시연)",
  description: "결제 내역을 분석해 캐시백을 더 받을 수 있는 온통대전 가맹점을 추천합니다. 예시 데이터로 동작하는 시연 버전입니다.",
  icons: { icon: "/app-icon.webp" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FF6B00" };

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
              <Overlays />
            </div>
          </main>
        </AppProvider>
      </body>
    </html>
  );
}
