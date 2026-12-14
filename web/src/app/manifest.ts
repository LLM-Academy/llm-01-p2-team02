import type { MetadataRoute } from "next";

/** 홈 화면에 설치했을 때의 이름·아이콘·여는 방식(주소창 없이 앱처럼) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "챙겼슈?",
    short_name: "챙겼슈?",
    description: "결제 내역을 분석해 캐시백을 더 받을 수 있는 온통대전 가맹점을 추천합니다.",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FFFFFF",
    theme_color: "#FFFFFF",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
