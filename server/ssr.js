// SSR 서버
// rsc.js에서 JSX JSON을 받아와 HTML로 변환하거나, 클라이언트에 JSX를 그대로 전달합니다.
// 엣지 환경에서 실행하여 HTML 생성 및 정적 자산을 제공할 수 있습니다.

import { createServer } from "http";
import { readFile } from "fs/promises";
import { renderJSXToHTML } from "../renderJSXToHTML.js";

const RSC_URL = "http://localhost:9090";

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === "/client.js") {
      // 정적 파일 서빙 (번들된 클라이언트 JS)
      await sendScript(res, "./client.bundle.js");
    } else if (url.searchParams.has("jsx")) {
      // 클라이언트 사이드 네비게이션용: RSC 서버에서 받은 JSX JSON을 그대로 패스스루
      url.searchParams.delete("jsx");
      const clientJSXString = await fetchFromRSC(url);
      res.setHeader("Content-Type", "application/json");
      res.end(clientJSXString);
    } else {
      // 초기 페이지 요청: RSC 서버에서 JSX JSON을 받아 HTML로 렌더링
      const clientJSXString = await fetchFromRSC(url);
      const clientJSX = JSON.parse(clientJSXString, parseJSX);
      let html = await renderJSXToHTML(clientJSX);
      // hydration용 초기 JSX 데이터를 client.js보다 먼저 삽입
      const dataScript = `<script>window.__INITIAL_CLIENT_JSX_STRING__ = ${JSON.stringify(clientJSXString).replace(/</g, "\\u003c")}</script>`;
      // 함수형 replacer 사용: 문자열 replacer는 $$를 $로 치환하는 특수 패턴이 있어서 $$typeof가 깨짐
      html = html.replace(`<script src=/client.js>`, () => dataScript + `<script src=/client.js>`);
      res.setHeader("Content-Type", "text/html");
      res.end(html);
    }
  } catch (err) {
    console.error(err);
    const statusCode = err.statusCode ?? 500;
    res.writeHead(statusCode);
    res.end(`<h1>${statusCode === 404 ? "Not Found" : "Internal Server Error"}</h1>`);
  }
}).listen(8080);

console.log("SSR server listening on port 8080");

// RSC 서버에서 JSX JSON을 가져옴
async function fetchFromRSC(url) {
  const rscUrl = new URL(url.pathname, RSC_URL);
  const response = await fetch(rscUrl);
  if (!response.ok) {
    const err = new Error(`RSC server responded with ${response.status}`);
    err.statusCode = response.status;
    throw err;
  }
  return await response.text();
}

async function sendScript(res, filename) {
  const content = await readFile(filename, "utf8");
  res.setHeader("Content-Type", "text/javascript");
  res.end(content);
}

// RSC 서버에서 받은 JSX JSON을 파싱할 때 Symbol 복원
function parseJSX(key, value) {
  if (value === "$RE") {
    return Symbol.for("react.transitional.element");
  } else if (typeof value === "string" && value.startsWith("$$")) {
    return value.slice(1);
  } else {
    return value;
  }
}
