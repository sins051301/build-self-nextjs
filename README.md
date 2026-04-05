# build-self-nextjs

Next.js의 핵심 아키텍처(RSC, SSR, CSR)를 프레임워크 없이 직접 구현하는 교육용 프로젝트입니다.

## Why?

Next.js를 사용하면서 내부에서 어떤 일이 일어나는지 궁금했다면, 이 프로젝트가 답입니다.
순수 Node.js 서버 위에서 React Server Components, Server-Side Rendering, Client-Side Navigation을 단계적으로 구축합니다.

## Architecture

```
┌─────────────┐       HTTP (JSON)       ┌─────────────┐
│  Browser     │ ◄──────────────────────► │  SSR Server  │
│  (client.js) │       :8080             │  (ssr.js)    │
└─────────────┘                          └──────┬──────┘
                                                │ HTTP (JSON)
                                                ▼
                                         ┌─────────────┐
                                         │  RSC Server  │
                                         │  (rsc.js)    │
                                         │  :9090       │
                                         └─────────────┘
```

| Server | Role | Deployment |
|--------|------|------------|
| **RSC Server** (9090) | 컴포넌트 실행, 데이터 접근 | 데이터 센터 |
| **SSR Server** (8080) | HTML 생성, 정적 파일 서빙 | 엣지 |

## What's Implemented

- **React Server Components** - async 서버 컴포넌트 실행 + 클라이언트 컴포넌트 참조 분리
- **Server-Side Rendering** - JSX → HTML 변환으로 빠른 첫 화면
- **Client-Side Navigation** - 새로고침 없는 페이지 전환 (JSX JSON fetch + React diffing)
- **Hydration** - 서버 HTML에 React를 연결하여 인터랙션 활성화
- **Symbol 직렬화** - `$$typeof` 보안 메커니즘을 JSON으로 전달하는 방법

## What's Next

- [ ] RSC Streaming (NDJSON 기반 점진적 전송)
- [ ] SSR HTML Streaming (Out-of-Order Streaming)
- [ ] CSR Navigation Streaming

자세한 설계는 [RSC Streaming Design](docs/superpowers/specs/2026-04-05-rsc-streaming-design.md)을 참고하세요.

## Quick Start

```bash
npm install

# 클라이언트 번들 빌드 + 두 서버 동시 실행
npm run start

# 또는 개별 실행
npm run build:client     # 클라이언트 번들 빌드
npm run start:rsc        # RSC 서버 (포트 9090)
npm run start:ssr        # SSR 서버 (포트 8080)
```

브라우저에서 http://localhost:8080 접속

## Project Structure

```
server/
  rsc.js                    # RSC 서버 - 컴포넌트 실행, JSX JSON 반환
  ssr.js                    # SSR 서버 - HTML 변환, 정적 파일 서빙
Router.js                   # URL → 페이지 컴포넌트 라우팅
blog.js                     # 블로그 서버 컴포넌트들
Counter.js                  # 클라이언트 컴포넌트 예시
clientComponentMap.js       # 클라이언트 컴포넌트 레지스트리
renderJSXToClientJSX.js     # 서버 컴포넌트 실행 + 클라이언트 참조 분리
renderJSXToHTML.js          # JSX → HTML 문자열 변환
client.js                   # Hydration + CSR 네비게이션
docs/architecture.md        # 상세 아키텍처 문서
```

## Tech Stack

- **React 19** (react, react-dom)
- **Node.js** (순수 http 서버)
- **esbuild** (클라이언트 번들링)
- **Babel** (서버 측 JSX 변환)
