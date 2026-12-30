# @automatio-ai/pi-web

Web tools for the [Pi coding agent](https://pi.dev), through the [Automatio](https://automatio.ai) API.

| Tool | What it does |
|------|--------------|
| `automatio_web_search` | Search the web |
| `automatio_read_page` | Read one page as Markdown |
| `automatio_screenshot` | Take a screenshot of a page |
| `automatio_research_task` | Give a task to a separate agent and get its written answer |

## Install

```bash
pi install npm:@automatio-ai/pi-web
export AUTOMATIO_API_KEY=your-key
```

Make the key at https://automatio.ai/integrations?tab=api-keys. Then ask Pi, for example: "Search for the newest SQLite release notes and read the first page".

## What is sent and what it costs

Your queries, page addresses and task texts go to `automatio.ai` with your key. Calls are paid in Automatio credits. A new account has 1,000 free credits, no card. Paid plans start at $18 a month. No other network calls, no telemetry.

Support: support@automatio.ai. License: MIT.
