import { createServer } from "http";
import { renderJSXToClientJSX } from "./renderJSXToClientJSX.js";
import { BlogPostPage, BlogLayout, BlogPostPageForBlogLayout } from "./blog.js";
import { readFile } from "fs/promises";
import {Router} from "./Router.js";
import { renderJSXToHTML } from "./renderJSXToHTML.js";

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if(url.pathname === "/client.js"){
      // 클라이언트 JS 파일 요청 처리
      // 모든 요청을 수동으로 처리해야 합니다. 정적 파일 서빙이 자동으로 되지 않습니다.
      // client.js가 아닌 client.bundle.js를 서빙하는 이유:
      // client.js에는 import { hydrateRoot } from "react-dom/client" 같은 bare import가 있는데,
      // 브라우저는 node_modules를 모르기 때문에 이런 import를 해석할 수 없음.
      // esbuild가 react-dom 등 의존성을 client.js와 합쳐서 하나의 번들 파일로 만들어줌.
      await sendScript(res, "./client.bundle.js");
    }else if(url.searchParams.has("jsx")) {
      // 클라이언트 사이드 네비게이션용: ?jsx 파라미터가 있으면
      // JSX 트리를 JSON으로 응답하여 새로고침 없이 화면 업데이트
      url.searchParams.delete("jsx"); // Router에는 실제 경로만 전달
      await sendJSX(res, <Router url={url} />);
    }
    else{
      // 일반 페이지 요청: JSX를 HTML로 렌더링하여 응답
      await sendHTML(res, <Router url={url} />);
    }
  } catch (err) {
    console.error(err);
    const statusCode = err.statusCode ?? 500;
    res.writeHead(statusCode);
    res.end(`<h1>${statusCode === 404 ? "Not Found" : "Internal Server Error"}</h1>`);
  }
}).listen(8080);

async function sendHTML(res, jsx) {

  //먼저, renderJSXToClientJSX클라이언트 JSX를 생성하기 위해 구성 요소를 실행합니다.
  //그런 다음 React는 renderToString클라이언트의 JSX를 HTML로 변환합니다
  const clientJSX = await renderJSXToClientJSX(jsx);
  let html = await renderJSXToHTML(clientJSX);
  // 초기 JSX를 JSON으로 직렬화하여 client.js보다 먼저 실행되도록 삽입 (hydration용)
  const clientJSXString = JSON.stringify(clientJSX, stringifyJSX);
  const dataScript = `<script>window.__INITIAL_CLIENT_JSX_STRING__ = ${JSON.stringify(clientJSXString).replace(/</g, "\\u003c")}</script>`;
  // renderJSXToHTML은 속성에 따옴표를 안 붙임 → <script src=/client.js>
  // 함수형 replacer 사용: 문자열 replacer는 $$를 $로 치환하는 특수 패턴이 있어서 $$typeof가 깨짐
  html = html.replace(`<script src=/client.js>`, () => dataScript + `<script src=/client.js>`);
  res.setHeader("Content-Type", "text/html");
  res.end(html);
}

async function sendScript(res, filename) {
  const content = await readFile(filename, "utf8");
  res.setHeader("Content-Type", "text/javascript");
  res.end(content);
}

async function sendJSX(res, jsx) {
  const clientJSX = await renderJSXToClientJSX(jsx);
  const clientJSXString = JSON.stringify(clientJSX, stringifyJSX); // Indent with two spaces
  res.setHeader("Content-Type", "application/json");
  res.end(clientJSXString);
}

function stringifyJSX(key, value) {
  if (value === Symbol.for("react.transitional.element")) {
    // We can't pass a symbol, so pass our magic string instead.
    return "$RE"; // Could be arbitrary. I picked RE for React Element.
  } else if (typeof value === "string" && value.startsWith("$")) {
    // To avoid clashes, prepend an extra $ to any string already starting with $.
    return "$" + value;
  } else {
    return value;
  }
}