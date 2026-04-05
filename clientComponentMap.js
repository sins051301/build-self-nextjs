// 클라이언트 컴포넌트 맵
// 서버: 이 맵에 등록된 컴포넌트는 실행하지 않고 참조("$C:이름")로 직렬화
// 클라이언트: 참조를 받으면 이 맵에서 실제 컴포넌트를 찾아 렌더링


//서버: <Counter />를 만나면 실행하지 않고 type: "$C:Counter"로 자리만 표시
//JSON으로 전달: { $$typeof: ..., type: "$C:Counter", props: {} }
//클라이언트: parseJSX가 "$C:Counter"를 만나면 실제 Counter 함수로 교체
//React가 렌더링: 교체된 Counter 함수를 브라우저에서 실행 → useState, onClick 동작

import { Counter } from "./Counter.js";

// 클라이언트 컴포넌트를 추가하려면 여기에 등록
export const clientComponentMap = {
  Counter,
};
