# RSC Streaming Design

## Overview

현재 RSC 서버는 전체 JSX 트리를 한번에 JSON으로 직렬화하여 전송하고, SSR 서버는 이를 받아 완전한 HTML을 한번에 응답한다. 이를 **NDJSON 기반 스트리밍**으로 전환하여, async 서버 컴포넌트가 준비되는 대로 점진적으로 HTML을 클라이언트에 전달한다.

1단계로 초기 로드(SSR) 스트리밍만 구현하고, CSR 네비게이션 스트리밍은 이후 확장한다.

## Scope

- RSC 서버(9090): NDJSON 스트리밍 응답
- SSR 서버(8080): RSC 스트림 수신 + HTML Out-of-Order Streaming
- 클라이언트: hydration 방식 유지 (최소 변경)
- 두 서버 구조 유지
- Suspense fallback은 단순 "Loading..." 텍스트

## 1. RSC 스트리밍 프로토콜

### 현재 방식

```
// 모든 async 컴포넌트가 끝날 때까지 기다린 뒤 한번에 전송
{"$$typeof":"$RE","type":"html","props":{"children": ... 거대한 트리 ...}}
```

### 변경 후: NDJSON

```
0:{"$$typeof":"$RE","type":"html","props":{"children":{"$$typeof":"$RE","type":"body","props":{"children":["$L1","$L2"]}}}}
1:{"$$typeof":"$RE","type":"nav","props":{"children":"Blog"}}
2:{"$$typeof":"$RE","type":"article","props":{"children":"Hello World..."}}
```

### Placeholder 데이터 구조

`$L{id}` placeholder는 **문자열** `"$L1"`, `"$L2"` 형태로 JSX 트리의 children에 삽입된다. JSON 직렬화 시 `stringifyJSX`에서 `$` prefix 이스케이프 처리와 동일하게 다뤄진다.

### Placeholder ID 생성

요청 단위로 auto-increment 카운터를 사용한다. 각 요청마다 카운터를 0부터 시작하여 요청 간 격리를 보장한다.

### 동작 방식

1. `renderJSXToClientJSX`를 스트리밍 버전으로 수정
   - 동기적으로 해석 가능한 부분은 바로 트리에 포함
   - async 서버 컴포넌트를 만나면 `$L{id}` placeholder를 넣고, 해당 Promise를 등록
2. 루트 트리를 첫 번째 줄(`0:`)로 즉시 전송
3. 각 async 컴포넌트가 resolve되면 결과를 **재귀적으로** `renderJSXToClientJSX`로 처리
   - resolve된 결과 안에 또 다른 async 컴포넌트가 있으면 새로운 `$L{id}` placeholder를 생성하고 추가 Promise를 등록
   - 해당 줄(`1:`, `2:`, ...)을 전송하면, 이후 새로 등록된 Promise도 동일한 방식으로 처리
4. 모든 Promise가 완료되면 (pending Promise 수가 0이 되면) 스트림 종료

### 중첩 async 컴포넌트 예시

```
Router (async) → resolve → BlogLayout (sync) → children에 BlogPostPage (async)

0: { type: "html", children: { type: "body", children: "$L1" } }    ← Router를 $L1로
   (Router resolve 후, 결과 안에 BlogPostPage 발견)
1: { type: "nav", children: "Blog" }                                  ← Layout의 동기 부분
   + BlogPostPage를 $L2로
2: { type: "article", children: "Hello World" }                        ← BlogPostPage resolve
```

실제로는 Router가 resolve된 결과 전체를 재귀 처리하면서, 그 안의 async 컴포넌트(BlogPostPage)를 새 placeholder로 치환하고 추가 Promise를 등록한다.

### 변경 파일

- `renderJSXToClientJSX.js` - 스트리밍 모드 추가 (placeholder + Promise 수집 + 재귀적 처리)
- `server/rsc.js` - `res.end()` 대신 청크 단위 `res.write()`, Content-Type을 `application/x-ndjson`으로 변경

## 2. SSR HTML 스트리밍

### 동작 방식

1. RSC 서버로부터 첫 번째 줄(`0:`)을 받으면 루트 트리를 HTML로 변환 시작
2. `$L{id}` placeholder를 만나면:
   - Suspense fallback HTML 삽입: `<div id="B:1">Loading...</div>`
   - 여기까지의 HTML을 클라이언트에 flush
3. 후속 줄(`1:`, `2:`, ...)이 도착하면:
   - 해당 청크를 HTML로 렌더링
   - 교체 스크립트를 삽입하여 클라이언트에 flush:
   ```html
   <div hidden id="S:1"><article>Hello World...</article></div>
   <script>
     document.getElementById('B:1').replaceChildren(
       ...document.getElementById('S:1').childNodes
     );
     document.getElementById('S:1').remove();
   </script>
   ```
4. 모든 청크가 도착하면 hydration용 전체 JSX 데이터 + `client.js` 스크립트를 마지막에 flush하고 스트림 종료

### SSR 서버의 RSC 스트림 수신 방법

`fetchFromRSC`를 스트리밍 방식으로 변경한다. Node.js의 `fetch` API가 반환하는 `response.body`(ReadableStream)를 `TextDecoderStream`으로 디코딩한 뒤, 줄바꿈(`\n`) 기준으로 버퍼를 분할하여 NDJSON 줄 단위로 파싱한다.

```js
// 개념적 구조
const response = await fetch(rscUrl);
const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = '';

while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  // 줄바꿈 기준으로 분할하여 각 줄을 처리
  const lines = buffer.split('\n');
  buffer = lines.pop(); // 마지막 불완전한 줄은 버퍼에 유지
  for (const line of lines) {
    if (line) processNDJSONLine(line);
  }
}
```

### Hydration용 전체 JSX 조립

SSR 서버가 NDJSON 청크를 수신하면서 자체적으로 완성본을 조립한다:
1. `0:` 줄의 루트 트리를 저장
2. 후속 줄이 도착할 때마다, 루트 트리 내의 `$L{id}` placeholder를 실제 resolve된 값으로 교체
3. 모든 청크가 도착하면 완성된 트리를 `JSON.stringify`하여 `__INITIAL_CLIENT_JSX_STRING__`에 삽입

### 에러 처리

async 컴포넌트 resolve 중 에러 발생 시, 해당 슬롯의 fallback을 에러 메시지로 교체하는 스크립트를 flush한다:

```html
<script>
  document.getElementById('B:1').innerHTML = 'Error loading content';
</script>
```

스트림 자체가 중단된 경우(RSC 서버 연결 끊김), SSR 서버는 남은 fallback을 그대로 유지하고 스트림을 종료한다.

### Fast Path: 동기 컴포넌트만 있는 경우

모든 서버 컴포넌트가 동기적이면 NDJSON이 `0:` 한 줄로만 구성된다. 이 경우 SSR 서버에서 fallback 없이 바로 완전한 HTML을 flush한다. 별도 분기 로직 없이 "pending Promise 수 = 0"으로 자연스럽게 처리된다.

### 핵심 포인트

- Next.js/React의 **Out-of-Order Streaming** 패턴과 동일
- JS 로드 전에도 교체 스크립트로 콘텐츠가 채워짐
- RSC → SSR 간 통신도 response body를 스트림으로 읽음

### 변경 파일

- `renderJSXToHTML.js` - placeholder(`$L{id}` 문자열) 인식 + 청크별 HTML 생성
- `server/ssr.js` - RSC 스트림 수신 (ReadableStream + 줄 분할) + HTML 점진적 flush

## 3. 클라이언트 Hydration

### 동작 방식

1. SSR 서버가 스트림 마지막에 완성된 전체 JSX 데이터를 삽입:
   ```html
   <script>
     window.__INITIAL_CLIENT_JSX_STRING__ = '...완성된 전체 트리...';
   </script>
   <script src=/client.js></script>
   ```
2. `client.js`는 기존과 동일하게 `hydrateRoot(document, getInitialClientJSX())`로 hydration
3. CSR 네비게이션도 기존 방식 그대로 유지 (1단계에서는 미적용)

### 핵심 포인트

- 클라이언트 코드 변경 최소화
- 교체 스크립트는 hydration 전에 이미 실행되어 DOM이 완성된 상태
- 2단계(CSR 스트리밍)에서 `fetchClientJSX`를 스트리밍 파서로 교체 예정

### 변경 파일

- `client.js` - 변경 거의 없음
- `server/ssr.js` - 스트림 마지막에 완성된 JSX 데이터 삽입

## 4. 구현 순서

### Step 1: RSC 스트리밍

- `renderJSXToClientJSX.js`를 스트리밍 버전으로 수정
- `server/rsc.js`에서 NDJSON 청크 단위 전송
- 검증: `curl localhost:9090/`으로 줄 단위 청크 도착 확인

### Step 2: SSR 스트림 수신 + HTML 스트리밍

- `server/ssr.js`에서 RSC 응답을 스트림으로 읽기
- `renderJSXToHTML.js`에서 `$L{id}` placeholder를 fallback HTML로 변환
- 후속 청크 도착 시 교체 스크립트 flush
- 검증: 브라우저에서 느린 컴포넌트 시뮬레이션으로 점진적 로딩 확인

### Step 3: Hydration 연결

- 스트림 완료 후 완성된 JSX를 `__INITIAL_CLIENT_JSX_STRING__`에 삽입
- hydration 정상 동작 확인 (Counter 클릭 등 인터랙션)
- 검증: hydration 에러 없이 클라이언트 컴포넌트 동작

### Step 4: 검증용 인위적 지연 추가

- 블로그 컴포넌트에 `await sleep(2000)` 지연으로 스트리밍 효과 확인
- 성공 기준:
  - `curl -N localhost:9090/`에서 NDJSON 줄이 시간차를 두고 도착
  - 브라우저 DevTools Network 탭에서 HTML 응답이 여러 chunk로 나뉘어 도착
  - 첫 바이트 도착 시 "Loading..." 텍스트가 보이고, 2초 후 실제 콘텐츠로 교체
  - hydration 후 Counter 클릭 등 인터랙션 정상 동작
  - CSR 네비게이션(`<a>` 클릭으로 페이지 이동)도 정상 동작
- 완료 후 지연 제거

## Architecture Diagram

```
[Browser]
  |
  | GET /
  v
[SSR Server :8080]
  |
  | fetch (streaming)
  v
[RSC Server :9090]
  |
  | renderJSXToClientJSX (streaming)
  | NDJSON lines: 0:{root tree with $L refs}
  |                1:{resolved chunk}
  |                2:{resolved chunk}
  v
[SSR Server]
  |
  | line 0 → HTML with <div id="B:1">Loading...</div> → flush
  | line 1 → <div hidden id="S:1">...</div><script>replace</script> → flush
  | line 2 → <div hidden id="S:2">...</div><script>replace</script> → flush
  | done   → <script>__INITIAL_CLIENT_JSX_STRING__=...</script> → flush + end
  v
[Browser]
  |
  | 1. 점진적 HTML 수신 (Loading... → 실제 콘텐츠)
  | 2. client.js 로드 → hydrateRoot()
  | 3. 인터랙션 가능
```

## 5. CSR 네비게이션 하위 호환성

1단계에서 RSC 서버가 항상 NDJSON으로 응답하므로, CSR 네비게이션(`?jsx`) 경로에서 SSR 서버가 NDJSON을 수신 후 완성된 단일 JSON으로 조립하여 클라이언트에 전달한다. `client.js`의 `fetchClientJSX`는 변경 없이 기존 방식(단일 JSON parse)을 유지한다.

```
[Client] → GET /post?jsx → [SSR Server] → fetch stream from RSC → 조립 → 단일 JSON 응답 → [Client]
```

## Architecture Diagram (CSR 포함)

```
초기 로드 (SSR Streaming):
[Browser] → GET / → [SSR :8080] → fetch stream → [RSC :9090]
                   ← chunked HTML (fallback → replace scripts → hydration data)

CSR 네비게이션 (기존 방식 유지):
[Browser] → GET /post?jsx → [SSR :8080] → fetch stream → [RSC :9090]
                           ← 완성된 단일 JSON (SSR가 NDJSON을 조립)
```

## Out of Scope (2단계)

- CSR 네비게이션 시 RSC 스트리밍 (`fetchClientJSX` 스트리밍 파서)
- Suspense 컴포넌트 지원 (React의 Suspense boundary 활용)
- 에러 boundary 스트리밍
