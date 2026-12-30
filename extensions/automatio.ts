import { randomUUID } from "node:crypto";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const BASE_URL = "https://automatio.ai/api/v1";
const KEYS_URL = "https://automatio.ai/integrations?tab=api-keys";
const TIMEOUT_MS = 90_000;
const TASK_WAIT_MS = 15 * 60_000;
const POLL_MS = 4000;
/** Pi keeps a tool's whole answer in context, so long pages are cut here. */
const MAX_CHARS = 40_000;

async function request(path: string, body: unknown, signal?: AbortSignal): Promise<any> {
  const key = (process.env.AUTOMATIO_API_KEY ?? "").trim();
  if (!key) {
    throw new Error(`Set AUTOMATIO_API_KEY. Create a key at ${KEYS_URL}`);
  }
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(BASE_URL + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      authorization: `Bearer ${key}`,
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    // The key goes to automatio.ai only.
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  const answer: any = await response.json().catch(() => null);
  if (!response.ok || answer?.success === false) {
    const said = [answer?.error, answer?.remedy?.action].filter(Boolean).join(" ");
    throw new Error(`Automatio (${response.status}): ${said || "the call was refused"}`);
  }
  return answer;
}

async function tool(name: string, params: unknown, signal?: AbortSignal): Promise<any> {
  const answer = await request(`/tools/${name}`, params, signal);
  return answer.data ?? {};
}

function text(value: string) {
  const cut = value.length > MAX_CHARS ? `${value.slice(0, MAX_CHARS)}\n\n[cut after ${MAX_CHARS} characters]` : value;
  return { content: [{ type: "text" as const, text: cut }], details: {} };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

export default function automatio(pi: ExtensionAPI) {
  pi.registerTool({
    name: "automatio_web_search",
    label: "Automatio search",
    description: "Search the web. Returns the title, address and a short preview of each page.",
    parameters: Type.Object({ query: Type.String({ description: "The words to search for." }) }),
    async execute(_id, params, signal) {
      const data = await tool("web_search", { query: params.query }, signal);
      const lines = (data.results ?? []).map(
        (r: any, i: number) => `${i + 1}. ${r.title ?? ""}\n${r.url ?? ""}\n${r.description ?? ""}`
      );
      return text(lines.join("\n\n") || "No results.");
    },
  });

  pi.registerTool({
    name: "automatio_read_page",
    label: "Automatio read page",
    description: "Read one web page. Returns its title and main content as Markdown.",
    parameters: Type.Object({ url: Type.String({ description: "The full address of the page." }) }),
    async execute(_id, params, signal) {
      const data = await tool("web_read_url", { url: params.url }, signal);
      return text(`# ${data.title ?? ""}\n\n${data.content ?? ""}`);
    },
  });

  pi.registerTool({
    name: "automatio_screenshot",
    label: "Automatio screenshot",
    description: "Take a screenshot of a web page. Returns a link to the picture and when the link stops working.",
    parameters: Type.Object({ url: Type.String({ description: "The full address of the page." }) }),
    async execute(_id, params, signal) {
      const data = await tool("web_screenshot", { url: params.url }, signal);
      return text(`${data.screenshotUrl ?? "No picture."}${data.expiresAt ? `\nThe link works until ${data.expiresAt}.` : ""}`);
    },
  });

  pi.registerTool({
    name: "automatio_research_task",
    label: "Automatio task",
    description:
      "Give a task to a separate Automatio agent and get its written answer. It searches and opens pages in its own context. It can take several minutes.",
    parameters: Type.Object({
      goal: Type.String({ description: "What should be done, with every fact the agent needs. It does not see this conversation." }),
    }),
    async execute(_id, params, signal, onUpdate) {
      const started = await request("/agent", { goal: params.goal, idempotencyKey: `pi-${randomUUID()}` }, signal);
      const jobId = String(started.jobId);
      const until = Date.now() + TASK_WAIT_MS;
      for (;;) {
        const task = await request(`/agent/${encodeURIComponent(jobId)}`, undefined, signal);
        if (task.status === "completed") {
          return text(task.result ?? "");
        }
        if (task.status === "failed" || task.status === "cancelled") {
          throw new Error(`Automatio task ${jobId} ${task.status}.`);
        }
        if (task.status === "awaiting_input") {
          return text(`Automatio task ${jobId} waits for an answer. Open it at https://automatio.ai to continue.\n\n${task.result ?? ""}`);
        }
        if (Date.now() > until) {
          return text(`Automatio task ${jobId} is still running. It will finish on its own; see https://automatio.ai.`);
        }
        onUpdate?.({ content: [{ type: "text", text: `Task ${jobId} is running.` }], details: {} });
        await sleep(POLL_MS, signal);
      }
    },
  });
}
