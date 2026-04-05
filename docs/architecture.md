# Next.js 처음부터 만들기 - 아키텍처 정리

## 개요

이 프로젝트는 Next.js/React Server Components의 핵심 원리를 직접 구현하여 이해하는 것을 목표로 합니다.
순수 Node.js 서버 위에 SSR, CSR, RSC를 단계적으로 구축했습니다.

---

## 전체 아키텍처

```
┌─────────────┐       HTTP (JSON)       ┌─────────────┐
│  브라우저     │ ◄──────────────────────► │  SSR 서버    │
│  (client.js) │       :8080             │  (ssr.js)    │
└─────────────┘                          └──────┬──────┘
                                                │ HTTP (JSON)
                                                ▼
                                         ┌─────────────┐
                                         │  RSC 서버    │
                                         │  (rsc.js)    │
                                         │  :9090       │
                                         └─────────────┘
```

### 왜 서버를 두 개로 나눴나?

| 서버 | 역할 | 배치 위치 |
|------|------|----------|
| **RSC 서버** (rsc.js) | 컴포넌트 실행, DB 접근 | 데이터 센터 가까이 (지연시간 최소화) |
| **SSR 서버** (ssr.js) | HTML 생성, 정적 파일 서빙 | 엣지 환경 (유저와 가까이) |

두 단계는 서로 독립적이므로, 같은 프로세스나 같은 컴퓨터에서 실행할 필요가 없습니다.

---

## 파일별 역할

### 서버 측

| 파일 | 역할 |
|------|------|
| `server/rsc.js` | 컴포넌트를 실행하고 **항상 JSX JSON만** 반환하는 서버 (포트 9090) |
| `server/ssr.js` | RSC에서 JSX JSON을 받아 **HTML로 변환**하거나, 클라이언트에 JSX를 **패스스루**하는 서버 (포트 8080) |
| `renderJSXToClientJSX.js` | JSX 트리를 순회하며 **서버 컴포넌트는 실행**, **클라이언트 컴포넌트는 참조로 남김** |
| `renderJSXToHTML.js` | JSX 객체 트리를 **HTML 문자열로 변환** (SSR용) |
| `Router.js` | URL 경로에 따라 적절한 페이지 컴포넌트를 반환 |
| `blog.js` | 블로그 관련 서버 컴포넌트들 (BlogLayout, BlogPostPage 등) |

### 클라이언트 측

| 파일 | 역할 |
|------|------|
| `client.js` | React hydration, 클라이언트 사이드 네비게이션, JSX 파싱 |
| `client.bundle.js` | esbuild로 번들링된 클라이언트 코드 (react-dom 포함) |
| `Counter.js` | 클라이언트 컴포넌트 예시 (useState, onClick) |
| `clientComponentMap.js` | 클라이언트 컴포넌트 이름 → 실제 함수 매핑 |

### 빌드/설정

| 파일 | 역할 |
|------|------|
| `babel-loader.mjs` | Node.js용 ESM 로더 - 서버 측 JSX를 실행 시점에 변환 |
| `package.json` | 스크립트 정의 (build:client, start:rsc, start:ssr) |

---

## 핵심 흐름

### 1. 첫 페이지 로드 (SSR)

```
브라우저가 http://localhost:8080/ 요청
        │
        ▼
    SSR 서버 (ssr.js)
        │
        │ fetchFromRSC() → http://localhost:9090/ 요청
        ▼
    RSC 서버 (rsc.js)
        │
        │ renderJSXToClientJSX(<Router />)
        │   → 서버 컴포넌트(Router, BlogLayout 등) 실행
        │   → 클라이언트 컴포넌트(Counter)는 "$C:Counter"로 마킹
        │
        │ JSON.stringify(clientJSX, stringifyJSX)
        │   → Symbol(react.transitional.element) → "$RE"
        │   → "$C:Counter" → "$$C:Counter" ($ 이스케이프)
        │
        ▼ JSX JSON 응답
    SSR 서버
        │
        │ renderJSXToHTML(clientJSX) → HTML 문자열 생성
        │ + <script>window.__INITIAL_CLIENT_JSX_STRING__ = ...</script> 삽입
        │
        ▼ HTML 응답
    브라우저
        │
        │ 1. HTML 화면 표시 (빠른 첫 화면)
        │ 2. client.bundle.js 로드
        │ 3. getInitialClientJSX()로 초기 JSX 파싱
        │    → "$RE" → Symbol 복원
        │    → "$$C:Counter" → clientComponentMap["Counter"] (실제 함수)
        │ 4. hydrateRoot(document, clientJSX) → React가 DOM에 연결
        │ 5. Counter 컴포넌트의 useState, onClick 활성화
        ▼
    인터랙티브한 페이지 완성
```

### 2. 클라이언트 사이드 네비게이션 (CSR)

```
유저가 링크 클릭 (예: /hello-world)
        │
        │ e.preventDefault() → 브라우저 기본 새로고침 방지
        │ history.pushState() → URL만 변경
        │
        ▼
    client.js의 navigate() 함수
        │
        │ fetch("/hello-world?jsx") → SSR 서버에 JSX 요청
        ▼
    SSR 서버 (ssr.js)
        │
        │ ?jsx 파라미터 감지 → HTML 대신 JSON으로 응답
        │ fetchFromRSC() → RSC 서버에서 JSX JSON 가져옴
        │
        ▼ JSX JSON 패스스루
    client.js
        │
        │ JSON.parse(response, parseJSX)
        │   → Symbol 복원 + 클라이언트 컴포넌트 교체
        │
        │ root.render(clientJSX)
        │   → React가 기존 DOM과 비교(diffing)
        │   → 바뀐 부분만 업데이트
        │   → <input> 값 등 기존 상태 유지
        ▼
    새로고침 없이 페이지 전환 완료
```

---

## 서버 컴포넌트 vs 클라이언트 컴포넌트

### 서버 컴포넌트 (기본)

```js
// blog.js - 서버에서 실행됨
export function BlogLayout({ children }) {
  return <html><body>{children}</body></html>;
}
```

- RSC 서버에서 **실행**되어 결과 JSX가 반환됨
- `async/await`, 파일 시스템 접근 가능
- `useState`, `onClick` 등 브라우저 API 사용 불가

### 클라이언트 컴포넌트

```js
// Counter.js - 브라우저에서 실행됨
export function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>클릭: {count}</button>;
}
```

- RSC 서버에서 **실행하지 않고** `"$C:Counter"` 참조로 직렬화
- 클라이언트에서 실제 함수로 교체되어 **브라우저에서 실행**
- `useState`, `onClick` 등 인터랙션 가능
- `clientComponentMap.js`에 등록 필요

### 클라이언트 컴포넌트가 동작하는 원리

```
서버 (renderJSXToClientJSX):
  <Counter /> 만남
    → clientComponentMap에 "Counter"가 있는지 확인
    → 있으면 실행하지 않고 { type: "$C:Counter", props: {} } 반환

직렬화 (stringifyJSX):
  "$C:Counter" → "$$C:Counter" ($ 이스케이프)

클라이언트 (parseJSX):
  "$$C:Counter"
    → "$$C:" 접두사 감지
    → clientComponentMap["Counter"] → 실제 Counter 함수로 교체
    → React가 브라우저에서 Counter 실행 → useState 동작
```

---

## 직렬화/역직렬화: Symbol과 $ 이스케이프

### 왜 필요한가?

React는 보안상 `$$typeof: Symbol.for("react.transitional.element")`로 유효한 JSX인지 검증합니다.
하지만 `Symbol`은 JSON으로 직렬화할 수 없습니다 (`JSON.stringify`에서 자동으로 빠짐).

서버 → 클라이언트로 JSX 객체를 JSON으로 전달하려면 Symbol을 문자열로 대체하고,
클라이언트에서 다시 Symbol로 복원해야 합니다.

### stringifyJSX (서버 → JSON)

```js
Symbol.for("react.transitional.element") → "$RE"    // Symbol을 문자열로
"$C:Counter"                             → "$$C:Counter" // $로 시작하는 문자열 이스케이프
"$anything"                              → "$$anything"  // 충돌 방지
```

### parseJSX (JSON → 클라이언트)

```js
"$RE"          → Symbol.for("react.transitional.element")  // Symbol 복원
"$$C:Counter"  → clientComponentMap["Counter"]              // 클라이언트 컴포넌트 교체
"$$anything"   → "$anything"                                // 이스케이프 해제
```

---

## 번들링이 필요한 이유

`client.js`에는 `import { hydrateRoot } from "react-dom/client"` 같은 bare import가 있습니다.
브라우저는 `node_modules`를 모르기 때문에 이런 import를 해석할 수 없습니다.

esbuild가 `client.js` + `react-dom` + `Counter.js` 등을 **하나의 파일(client.bundle.js)로 합쳐서**
브라우저가 바로 실행할 수 있게 만듭니다.

```bash
npx esbuild client.js --bundle --outfile=client.bundle.js \
  --format=esm --platform=browser --loader:.js=jsx --jsx=automatic
```

- `--loader:.js=jsx`: .js 파일에서 JSX 문법 허용
- `--jsx=automatic`: `import React` 없이 JSX 사용 (React 17+ automatic runtime)

---

## 주의할 점 / 삽질 포인트

### 1. `String.replace()`의 `$$` 특수 패턴

```js
// 잘못된 방법 - $$typeof가 $typeof로 바뀜
html = html.replace(target, dataScript + target);

// 올바른 방법 - 함수형 replacer 사용
html = html.replace(target, () => dataScript + target);
```

`String.replace()`의 두 번째 인자(문자열)에서 `$$`는 `$` 하나로 해석되는 JS 스펙입니다.
함수형 replacer를 사용하면 이 특수 패턴이 적용되지 않습니다.

### 2. React 19의 Symbol 변경

React 19에서는 `Symbol.for("react.element")` 대신 `Symbol.for("react.transitional.element")`를 사용합니다.
직렬화/역직렬화 코드에서 올바른 Symbol을 사용해야 합니다.

### 3. Hydration 불일치

서버에서 보낸 HTML과 클라이언트의 초기 JSX가 일치해야 합니다.
`__INITIAL_CLIENT_JSX_STRING__` 스크립트가 `client.js`보다 **먼저** 로드되어야 합니다.

### 4. 클라이언트 번들에 JSX 포함

esbuild에 `--loader:.js=jsx`와 `--jsx=automatic` 옵션이 필요합니다.
서버의 babel-loader는 서버 측에서만 동작하고, 클라이언트 파일에는 적용되지 않습니다.

---

## 실행 방법

```bash
# 의존성 설치
npm install

# 클라이언트 번들 빌드 + 두 서버 동시 실행
npm run start

# 또는 개별 실행
npm run build:client     # 클라이언트 번들 빌드
npm run start:rsc        # RSC 서버 (포트 9090)
npm run start:ssr        # SSR 서버 (포트 8080)
```

브라우저에서 `http://localhost:8080` 접속
