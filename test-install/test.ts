import { WebSearch, SearchEngine } from "websearch-tool";

async function main() {
  const ws = new WebSearch();
  await ws.init();

  console.log("=".repeat(60));
  console.log("Testing installed websearch-tool package");
  console.log("=".repeat(60));

  // Single engine
  console.log("\n--- Mojeek ---");
  const r1 = await ws.search("hello world", SearchEngine.Mojeek, 3);
  console.log(r1);

  // Brave
  console.log("\n--- Brave ---");
  const r2 = await ws.search("hello world", SearchEngine.Brave, 3);
  console.log(r2);

  // Multi-engine
  console.log("\n--- Multi (Mojeek + Brave) ---");
  const r3 = await ws.searchMulti("hello world", [
    SearchEngine.Mojeek,
    SearchEngine.Brave,
  ], 3, 5);
  console.log(r3);

  // Fetch a page
  console.log("\n--- Fetch page ---");
  const page = await ws.fetchPage("https://example.com");
  console.log(`Title: ${page.title}`);
  console.log(`Content: ${page.markdown.slice(0, 300)}`);

  await ws.close();
  console.log("\nAll tests passed.");
}

main().catch(console.error);
