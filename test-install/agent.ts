import OpenAI from "openai";
import { WebSearch, SearchEngine } from "websearch-tool";

const DEEPSEEK_BASE = "https://api.deepseek.com";
const API_KEY = "sk-166bb34f6cd04abe885fcc0ec10d294f";

const TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web. Returns markdown with titles, URLs, and snippets.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" },
          engine: { type: "string", enum: ["mojeek", "brave", "ecosia", "bing"], description: "Engine. Default: brave" },
          maxResults: { type: "number", description: "Max results. Default: 5" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_page",
      description: "Fetch and extract text content from a URL.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "Page URL" },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_and_fetch",
      description: "Search AND fetch full content of top results in one step.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query" },
          engine: { type: "string", enum: ["mojeek", "brave", "ecosia", "bing"], description: "Engine. Default: brave" },
          fetchCount: { type: "number", description: "Pages to fetch. Default: 2" },
        },
        required: ["query"],
      },
    },
  },
];

const ENGINE_MAP: Record<string, SearchEngine> = {
  mojeek: SearchEngine.Mojeek,
  brave: SearchEngine.Brave,
  ecosia: SearchEngine.Ecosia,
  bing: SearchEngine.Bing,
};

async function main() {
  const client = new OpenAI({ baseURL: DEEPSEEK_BASE, apiKey: API_KEY });
  const ws = new WebSearch();
  await ws.init();

  // ✏️  Write your query here:
  const QUERY = "What is the latest version of TypeScript and what are its new features?";

  console.log("╔══════════════════════════════════════════════╗");
  console.log("║  🤖 Agent starting                          ║");
  console.log("╚══════════════════════════════════════════════╝");
  console.log(`\n📝 Query: "${QUERY}"\n`);

  const messages: any[] = [
    { role: "system", content: "You are a research assistant with web search tools. Cite sources with URLs. Answer in clean markdown. Be concise. Make at most 3 tool calls total." },
    { role: "user", content: QUERY },
  ];

  let finalAnswer = "";

  for (let turn = 0; turn < 7; turn++) {
    console.log(`─── Turn ${turn + 1} ───`);
    const toolChoice = turn >= 5 ? "none" as const : "auto" as const;

    const response = await client.chat.completions.create({
      model: "deepseek-chat",
      messages,
      tools: TOOLS,
      tool_choice: toolChoice,
      stream: false,
    });

    const msg = response.choices[0]?.message;
    if (!msg) break;

    if (msg.tool_calls && msg.tool_calls.length > 0 && turn < 5) {
      messages.push(msg);

      for (const call of msg.tool_calls) {
        const fn = call.function;
        const args = JSON.parse(fn.arguments || "{}");
        console.log(`  🔧 ${fn.name}(${JSON.stringify(args)})`);

        let result = "";
        try {
          switch (fn.name) {
            case "web_search": {
              const eng = ENGINE_MAP[args.engine] || SearchEngine.Brave;
              result = await ws.search(args.query, eng, args.maxResults ?? 5);
              break;
            }
            case "fetch_page": {
              const page = await ws.fetchPage(args.url);
              result = `## ${page.title}\n\n${page.markdown.slice(0, 5000)}`;
              break;
            }
            case "search_and_fetch": {
              const eng = ENGINE_MAP[args.engine] || SearchEngine.Brave;
              result = await ws.searchAndFetch(args.query, eng, args.fetchCount ?? 2);
              break;
            }
          }
        } catch (e) {
          result = `Error: ${e}`;
        }
        console.log(`  ✅ ${result.length} chars — ${result.slice(0, 200).replace(/\n/g, " ")}…`);
        messages.push({ role: "tool", tool_call_id: call.id, content: result });
      }
      console.log("");
      continue;
    }

    finalAnswer = msg.content || "";
    if (finalAnswer) break;

    // Force answer
    if (turn >= 5) {
      messages.push({ role: "user", content: "Now answer my question based on all gathered information." });
      const forced = await client.chat.completions.create({
        model: "deepseek-chat", messages, tools: TOOLS, tool_choice: "none", stream: false,
      });
      finalAnswer = forced.choices[0]?.message?.content || "";
      break;
    }
  }

  console.log("╔══════════════════════════════════════════════╗");
  console.log("║  📋 Final Response                          ║");
  console.log("╚══════════════════════════════════════════════╝\n");
  console.log(finalAnswer || "(No response)");

  await ws.close();
}

main().catch(console.error);
