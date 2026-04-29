import { WebSearch, SearchEngine } from "./WebSearch/WebSearch.js";

async function main() {
  const ws = new WebSearch();
  // Note: HTTP methods don't need init() — no browser required

  console.log("=".repeat(60));
  console.log("HTTP: Mojeek (no browser, fast)");
  console.log("=".repeat(60));
  console.log(await ws.searchHttp("TypeScript tutorial", SearchEngine.Mojeek, 4));

  console.log("=".repeat(60));
  console.log("HTTP: Bing");
  console.log("=".repeat(60));
  console.log(await ws.searchHttp("TypeScript tutorial", SearchEngine.Bing, 4));

  console.log("=".repeat(60));
  console.log("HTTP: Multi (Mojeek + Bing)");
  console.log("=".repeat(60));
  console.log(await ws.searchHttpMulti("TypeScript tutorial", [
    SearchEngine.Mojeek,
    SearchEngine.Bing,
  ], 3, 5));

}

main().catch(console.error);
