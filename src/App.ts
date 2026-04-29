import { WebSearch, SearchEngine } from "./WebSearch/WebSearch.js";

async function main() {
  const ws = new WebSearch();
  await ws.init();

  // Single engine
  console.log(await ws.search("TypeScript tutorial", SearchEngine.Brave, 4));

  // Multi-engine
  console.log(await ws.searchMulti("TypeScript tutorial", [
    SearchEngine.Mojeek,
    SearchEngine.Brave,
  ], 3, 5));

  await ws.close();
}

main().catch(console.error);
