import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "온통대전 가맹점 추천 (시연)",
  description: "결제 내역을 분석해 캐시백을 더 받을 수 있는 온통대전 가맹점을 추천합니다. 예시 데이터로 동작하는 시연 버전입니다.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0284c7" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full bg-slate-200 text-slate-900">{children}</body>
    </html>
  );
}
