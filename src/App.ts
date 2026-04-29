import { WebSearch, SearchEngine } from "./WebSearch/WebSearch.js";

async function main() {
  const ws = new WebSearch();
  await ws.init();

  // Test 1: Mojeek
  console.log("=".repeat(60));
  console.log("TEST 1: Mojeek");
  console.log("=".repeat(60));
  console.log(await ws.search("TypeScript tutorial", SearchEngine.Mojeek, 4));

  // Test 2: Brave
  console.log("=".repeat(60));
  console.log("TEST 2: Brave");
  console.log("=".repeat(60));
  console.log(await ws.search("TypeScript tutorial", SearchEngine.Brave, 4));

  // Test 3: Multi-engine
  console.log("=".repeat(60));
  console.log("TEST 3: Multi-engine (Mojeek + Brave)");
  console.log("=".repeat(60));
  console.log(await ws.searchMulti("TypeScript tutorial", [
    SearchEngine.Mojeek,
    SearchEngine.Brave,
  ], 4, 6));

  // Test 4: Fetch page
  console.log("=".repeat(60));
  console.log("TEST 4: Fetch typescriptlang.org");
  console.log("=".repeat(60));
  const page = await ws.fetchPage("https://www.typescriptlang.org/");
  console.log(`Title: ${page.title}`);
  console.log(`Length: ${page.markdown.length} chars`);
  console.log(page.markdown.slice(0, 400));

  // Test 5: searchAndFetch
  console.log("\n" + "=".repeat(60));
  console.log("TEST 5: searchAndFetch");
  console.log("=".repeat(60));
  const combo = await ws.searchAndFetch("TypeScript quickstart", SearchEngine.Brave, 2);
  console.log(`Total length: ${combo.length} chars`);
  console.log(combo.slice(0, 800));

  await ws.close();
  console.log("\n\nAll 5 tests passed.");
}

main().catch(console.error);
