// Loads the package the way Pi does (its own extension loader) and runs its tools against a faked API.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { discoverAndLoadExtensions } from "@earendil-works/pi-coding-agent";

const entry = fileURLToPath(new URL("../extensions/automatio.ts", import.meta.url));
const seen = [];
process.env.AUTOMATIO_API_KEY = "test-key";
globalThis.fetch = async (url, options) => {
  seen.push(String(url));
  const path = new URL(url).pathname;
  const body = path.endsWith("web_search")
    ? { success: true, data: { results: [{ title: "Fake", url: "https://example.com/", description: "d" }] } }
    : path.endsWith("web_read_url")
      ? { success: true, data: { title: "Fake page", content: "body" } }
      : path.endsWith("web_screenshot")
        ? { success: true, data: { screenshotUrl: "https://example.com/s.png" } }
        : options.method === "POST"
          ? { jobId: "j1" }
          : { status: "completed", result: "done" };
  return new Response(JSON.stringify(body), { status: 200 });
};

const { extensions, errors } = await discoverAndLoadExtensions([entry], process.cwd(), process.env.PI_TEST_DIR);
assert.deepEqual(errors, []);
const tools = new Map(extensions.flatMap((e) => [...e.tools.values()]).map((t) => [t.definition.name, t.definition]));
assert.deepEqual([...tools.keys()].sort(), [
  "automatio_read_page",
  "automatio_research_task",
  "automatio_screenshot",
  "automatio_web_search",
]);
const run = async (name, params) => (await tools.get(name).execute("1", params)).content[0].text;
assert.match(await run("automatio_web_search", { query: "q" }), /Fake/);
assert.match(await run("automatio_read_page", { url: "https://example.com/" }), /Fake page/);
assert.match(await run("automatio_screenshot", { url: "https://example.com/" }), /s\.png/);
assert.equal(await run("automatio_research_task", { goal: "g" }), "done");
assert.equal(seen.length, 5);
console.log("Pi loaded the extension and ran its four tools");
