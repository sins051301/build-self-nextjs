import { hydrateRoot } from "react-dom/client";
import { clientComponentMap } from "./clientComponentMap.js";

const root = hydrateRoot(document, getInitialClientJSX());

function getInitialClientJSX() {
  // 서버가 HTML에 심어둔 초기 JSX JSON 문자열을 파싱하여 hydration에 사용
  const raw = window.__INITIAL_CLIENT_JSX_STRING__;
  const clientJSX = JSON.parse(raw, parseJSX);
  return clientJSX;
}
//클라이언트 측 JavaScript 로직을 추가하여 페이지 이동을 가로채도록 합니다 (이렇게 하면 페이지를 새로고침하지 않고도 수동으로 콘텐츠를 다시 가져올 수 있습니다).
//서버가 이후 탐색에서 HTML 대신 JSX를 전송하도록 설정하세요.
//클라이언트가 DOM을 파괴하지 않고 JSX 업데이트를 적용하도록 합니다(힌트: 이 부분에는 React를 사용할 것입니다).

let currentPathname = window.location.pathname;

async function fetchClientJSX(pathname) {
  const response = await fetch(pathname + "?jsx");
  const clientJSXString = await response.text();
  const clientJSX = JSON.parse(clientJSXString, parseJSX);
  return clientJSX;
}

//Symbol은 JSON.stringify에서 자동으로 빠지기 때문에, 
//그냥 직렬화하면 $$typeof가 사라져서 클라이언트에서 React가 JSX로 인식하지 못합니다.
function parseJSX(key, value) {
  if (value === "$RE") {
    // This is our special marker we added on the server.
    // Restore the Symbol to tell React that this is valid JSX.
    return Symbol.for("react.transitional.element");
  } else if (typeof value === "string" && value.startsWith("$$C:")) {
    // 클라이언트 컴포넌트 참조: "$$C:Counter" (서버에서 $이스케이프됨) → 실제 Counter 컴포넌트로 교체
    const componentName = value.slice(4);
    return clientComponentMap[componentName];
  } else if (typeof value === "string" && value.startsWith("$$")) {
    // This is a string starting with $. Remove the extra $ added by the server.
    return value.slice(1);
  } else {
    return value;
  }
}

//이는 의도적인 보안 메커니즘입니다. React는 기본적으로 네트워크에서 가져온 임의의 JSON 객체를 JSX 태그로 처리하지 않습니다.
// 핵심은 Symbol.for('react.element')`<Symbol>`과 같은 심볼 값이 JSON 직렬화 과정에서 제거된다는 점 입니다 JSON.stringify. 
// 이를 통해 앱 코드에서 직접 생성하지 않은 JSX가 렌더링되는 것을 방지할 수 있습니다.
//하지만 실제로 저희는 서버에서 이러한 JSX 노드를 생성 했고 , 클라이언트에서 렌더링하려고 합니다. 따라서 JSON$$typeof: Symbol.for("react.element") 
//직렬화가 불가능한 속성이라도 "전달"할 수 있도록 로직을 수정해야 합니다.

async function navigate(pathname) {
  currentPathname = pathname;
  const clientJSX = await fetchClientJSX(pathname);
  if (pathname === currentPathname) {
    root.render(clientJSX);
  }
}
  
  window.addEventListener("click", (e) => {
    // Only listen to link clicks.
    if (e.target.tagName !== "A") {
      return;
    }
    // Ignore "open in a new tab".
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    // Ignore external URLs.
    const href = e.target.getAttribute("href");
    if (!href.startsWith("/")) {
      return;
    }
    // Prevent the browser from reloading the page but update the URL.
    e.preventDefault();
    window.history.pushState(null, null, href);
    // Call our custom logic.
    navigate(href);
  }, true);
  
  window.addEventListener("popstate", () => {
    // When the user presses Back/Forward, call our custom logic too.
    navigate(window.location.pathname);
  });