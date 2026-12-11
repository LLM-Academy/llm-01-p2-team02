import type { ReactNode } from 'react';

/** 모바일 앱처럼 보이게 하는 틀. 화면이 넓으면(PC) 가운데에 폰 폭(430px)으로 고정하고 양옆을 회색으로 둔다. */
export function MobileFrame({ children }: { children: ReactNode }) {
  return (
    <div className="frame-outer">
      <div className="frame-inner">{children}</div>
    </div>
  );
}
