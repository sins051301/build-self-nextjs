// RSC 서버 (React Server Components)
// 컴포넌트를 실행하고 항상 JSX JSON만 반환합니다.
// DB 접근이 필요하다면 데이터 센터와 가까운 곳에서 실행하는 것이 좋습니다.

import { createServer } from "http";
import { renderJSXToClientJSX } from "../renderJSXToClientJSX.js";
import { Router } from "../Router.js";

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    // RSC 서버는 항상 JSX JSON만 반환
    const clientJSX = await renderJSXToClientJSX(<Router url={url} />);
    const clientJSXString = JSON.stringify(clientJSX, stringifyJSX);
    res.setHeader("Content-Type", "application/json");
    res.end(clientJSXString);
  } catch (err) {
    console.error(err);
    const statusCode = err.statusCode ?? 500;
    res.writeHead(statusCode);
    res.end();
  }
}).listen(9090);

console.log("RSC server listening on port 9090");

function stringifyJSX(key, value) {
  if (value === Symbol.for("react.transitional.element")) {
    return "$RE";
  } else if (typeof value === "string" && value.startsWith("$")) {
    return "$" + value;
  } else {
    return value;
  }
}
