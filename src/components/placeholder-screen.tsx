import type { ReactNode } from 'react';

type Props = {
  title: string;
  description: string;
  /** 이 화면이 실제로 동작하려면 필요한 백엔드 */
  backend?: string[];
  children?: ReactNode;
};

/** 시안 화면이 들어오기 전까지 자리를 잡아 두는 화면. 프론트엔드가 올라오면 화면 내용만 교체한다. */
export function PlaceholderScreen({ title, description, backend, children }: Props) {
  return (
    <div className="placeholder">
      <h1>{title}</h1>
      <p className="desc">{description}</p>
      {backend && backend.length > 0 && (
        <div className="card">
          <h2>필요한 백엔드</h2>
          {backend.map((b) => (
            <p key={b}>· {b}</p>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
