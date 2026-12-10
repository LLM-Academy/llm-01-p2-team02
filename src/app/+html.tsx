import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import { type PropsWithChildren } from 'react';

// 웹 전용: 모든 페이지를 감싸는 HTML 뼈대. 모바일 웹 앱(PWA)으로 쓰기 위한 설정을 넣는다.
export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes } = useServerDocumentContext();

  return (
    <html lang="ko">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <title>챙겼슈?</title>
        <meta name="theme-color" content="#FF6B00" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="챙겼슈?" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/icon-1024.png" />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
