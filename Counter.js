// 클라이언트 컴포넌트 - 브라우저에서 실행됨 (useState, onClick 사용)
import { useState } from "react";

export function Counter() {
  const [count, setCount] = useState(0);
  return (
    <button onClick={() => setCount(count + 1)}>
      클릭 횟수: {count}
    </button>
  );
}
