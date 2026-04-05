//renderJSXToHTML: 첫 페이지 로드 시 SSR용 → JSX를 HTML 문자열로 변환

import escapeHtml from "escape-html";
                       
export async function renderJSXToHTML(jsx) {
  try {
    if (jsx == null || typeof jsx === "boolean") {
      return "";
    } else if (typeof jsx === "string" || typeof jsx === "number") {
      return escapeHtml(String(jsx));
    } else if (Array.isArray(jsx)) {
      return (await Promise.all(jsx.map((child) => renderJSXToHTML(child)))).join("");
    } else if (typeof jsx === "object") {
      const $typeof = jsx.$$typeof;
      const isReactElement = $typeof === Symbol.for("react.transitional.element");

      if (isReactElement) {
        const props = jsx.props ?? {};
        const FRAGMENT = Symbol.for("react.fragment");

        if (jsx.type === FRAGMENT) {
          return await renderJSXToHTML(props.children);
        }

        // type이 함수인 경우 = 커스텀 컴포넌트 (서버 컴포넌트)
        // 예: <BlogLayout children={...}> → type은 BlogLayout 함수
        //   → BlogLayout({ children: ... })를 호출하면 <html><body>...</body></html> JSX를 반환
        //   → 반환된 JSX를 다시 renderJSXToHTML로 재귀 처리하여 HTML 문자열로 변환
        // "div", "html" 같은 문자열 type은 아래에서 바로 HTML 태그로 렌더링하지만,
        // 함수 type은 실행해야 실제 렌더링할 JSX를 알 수 있음
        if (typeof jsx.type === "function") {
          const Component = jsx.type;
          const props = jsx.props;
          const returnedJsx = await Component(props);
          return await renderJSXToHTML(returnedJsx);
        }

        // 클라이언트 컴포넌트 참조: 서버에서는 렌더링할 수 없으므로
        // placeholder를 삽입하고 클라이언트에서 hydration 시 실제 컴포넌트로 교체
        if (typeof jsx.type === "string" && jsx.type.startsWith("$C:")) {
          return "";
        }

        let html = "<" + jsx.type;
        for (const propName in props) {
          if (
            Object.prototype.hasOwnProperty.call(props, propName) &&
            propName !== "children"
          ) {
            html += " ";
            html += propName;
            html += "=";
            html += escapeHtml(String(props[propName]));
          }
        }
        html += ">";
        html += await renderJSXToHTML(props.children);
        html += "</" + jsx.type + ">";
        return html;
      }
    } else {
      const err = new Error(`Not implemented: unsupported JSX type "${typeof jsx}".`);
      err.statusCode = 500;
      throw err;
    }
  } catch (e) {
    if (!e.statusCode) {
      e.statusCode = 500;
    }
    throw e;
  }
}