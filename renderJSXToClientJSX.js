//구조적으로 이 함수는 와 유사 renderJSXToHTML하지만, HTML 대신 객체를 순회하고 반환합니다.
//renderJSXToClientJSX: 이후 페이지 이동 시 CSR용 → JSX를 객체 트리로 변환해서 React root.render()에 전달

import { clientComponentMap } from "./clientComponentMap.js";

export async function renderJSXToClientJSX(jsx) {
  if (jsx == null || typeof jsx === "boolean" || typeof jsx === "string" || typeof jsx === "number") {
    // 원시 값은 그대로 반환 (클라이언트에서 React가 처리)
    return jsx;
  } else if (Array.isArray(jsx)) {
    return await Promise.all(jsx.map((child) => renderJSXToClientJSX(child)));
  } else if (typeof jsx === "object") {
    if (jsx.$$typeof === Symbol.for("react.transitional.element")) {
      const props = jsx.props ?? {};

      if (typeof jsx.type === "function") {
        const Component = jsx.type;
        const componentName = Component.name;

        // 클라이언트 컴포넌트: 실행하지 않고 참조로 남김
        // 예: <Counter /> → { type: "$C:Counter", props: {...} }
        // 클라이언트에서 이 참조를 실제 컴포넌트로 교체하여 렌더링
        if (componentName in clientComponentMap) {
          const resolvedProps = {};
          for (const [propName, value] of Object.entries(props)) {
            resolvedProps[propName] = await renderJSXToClientJSX(value);
          }
          return {
            $$typeof: jsx.$$typeof,
            type: "$C:" + componentName,
            props: resolvedProps,
            ref: jsx.ref,
          };
        }

        // 서버 컴포넌트: 실행하여 해석
        const returnedJsx = await Component(props);
        return await renderJSXToClientJSX(returnedJsx);
      }

      // HTML 엘리먼트는 JSX 객체 형태로 유지하되, children만 재귀 처리
      const resolvedProps = {};
      for (const [propName, value] of Object.entries(props)) {
        resolvedProps[propName] = await renderJSXToClientJSX(value);
      }

      return {
        $$typeof: jsx.$$typeof,
        type: jsx.type,
        props: resolvedProps,
        ref: jsx.ref,
      };
    } else {
      // $$typeof가 없는 일반 객체 - 내부에 JSX가 있을 수 있으므로 재귀 처리
      // 예: BlogLayout의 props 객체 { children: <Main />, author: "Jae Doe" }
      //   → children에 JSX 컴포넌트가 있으므로 해석 필요
      //   → { children: { $$typeof: ..., type: "main", ... }, author: "Jae Doe" }
      return Object.fromEntries(
        await Promise.all(
          Object.entries(jsx).map(async ([propName, value]) => [
            propName,
            await renderJSXToClientJSX(value),
          ])
        )
      );
    }
  } else {
    throw new Error(`Not implemented: unsupported JSX type "${typeof jsx}".`);
  }
}
