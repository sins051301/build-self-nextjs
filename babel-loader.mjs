import babel from "@babel/core";

/**
 * babel-loader.mjs
 * ----------------
 * 이 파일은 Node의 "ESM 로더(load hook)"를 커스터마이즈해서,
 * 실행 시점에 `.js` 모듈을 Babel로 변환한 뒤 로드/실행하게 만드는 역할을 합니다.
 *
 * 왜 필요하냐?
 * - `server.js`는 `"type": "module"`(ESM) 환경이고, 그 안에 JSX(`<html>...</html>`)가 있습니다.
 * - Node 기본 ESM 로더는 JSX 문법을 "그대로" 이해하지 못합니다.
 * - 따라서 모듈 소스를 로드할 때(= Node가 실행하기 직전)에 Babel transform을 끼워 넣어
 *   JSX를 Node가 실행 가능한 JS 코드(React JSX runtime 호출 형태)로 바꿔야 합니다.
 *
 * 사용 방식:
 * - package.json에서 `node --loader ./babel-loader.mjs server.js` 형태로 실행합니다.
 * - Node가 ESM 모듈을 로드하려고 할 때 이 파일의 `load()` 훅을 호출합니다.
 *
 * 핵심 훅: `export async function load(url, context, defaultLoad)`
 * - `defaultLoad`는 Node의 "기본 로더"입니다. 일단 기본 로딩을 수행해 결과를 얻습니다.
 * - 그 결과가 "module" 포맷이고, URL이 로컬 파일(file://)이며, 확장자가 `.js`일 때만
 *   Babel transform을 적용합니다.
 *
 * transform 옵션 요약:
 * - `babelrc: false`, `configFile: false`:
 *   - 이 로더 안에서 고정된 프리셋만 사용하기 위함입니다.
 *   - 외부 `.babelrc`/`babel.config.*` 변화에 영향받지 않게 하여 동작을 예측 가능하게 만듭니다.
 * - `presets: [["@babel/preset-react", { runtime: "automatic" }]]`:
 *   - JSX를 "automatic runtime" 방식으로 변환합니다.
 *   - React가 설치돼 있으면(`react/jsx-runtime`) 변환된 코드가 동작합니다.
 *
 * 제한/주의:
 * - 이 로더는 `.js`에만 적용합니다. (`server.js`처럼 현재 프로젝트 코드는 `.js` 기준)
 * - 스타일/이미지 같은 non-JS 모듈 처리와는 무관합니다. (JS 모듈만 변환)
 * - 이 로더를 붙이면 개발 편의는 좋아지지만, 로드 시점 변환이 추가 비용이 생길 수 있습니다.
 */
export async function load(url, context, defaultLoad) {
  // 기본 로드를 먼저 실행하고, JS 모듈일 때만 변환합니다.
  const result = await defaultLoad(url, context, defaultLoad);

  if (result.format !== "module") return result;
  if (!url.startsWith("file://")) return result;
  if (!url.endsWith(".js")) return result;

  const transformResult = await babel.transformAsync(result.source, {
    filename: url,
    babelrc: false,
    configFile: false,
    presets: [["@babel/preset-react", { runtime: "automatic" }]],
  });

  if (!transformResult || !transformResult.code) return result;

  return {
    ...result,
    source: transformResult.code,
  };
}

