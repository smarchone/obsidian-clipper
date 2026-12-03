**You:** can Chrome DevTools MCP group tabs and get tab summaries

**AI Mode:**

**Chrome DevTools MCP** does not have built-in tools to create or manage Chrome tab groups, though ==an AI agent connected to it can read open tabs and summarize their contents==. [Chrome for Developers](https://developer.chrome.com/blog/chrome-devtools-mcp)

#### Grouping Tabs

- **No native tab-group tools:** Its toolset focuses on navigation (`list_pages`, `select_page`, `new_page`, `close_page`), interaction, network/console inspection, and performance tracing—not Chrome UI tab groups. [GitHub](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md)
- **Why tab grouping is limited:** Chrome tab groups are browser UI/extension-level structures rather than standard page debugging primitives exposed by the DevTools MCP toolset. If you need tab grouping, you typically use a browser extension or a dedicated tabs/extension MCP server rather than relying on DevTools MCP alone. [GitHub](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md)

#### Getting Tab Summaries

- **Indirectly, yes:** While there is no single `summarize_tabs` tool in the Chrome DevTools MCP tool reference, your AI host/agent can list open pages with `list_pages`, switch to or inspect each tab via `select_page`, `take_snapshot`, or `evaluate_script` (to pull titles, URLs, or text/DOM content), and then summarize them in its response. [GitHub](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md)
- **Practical caveat:** Inspecting and summarizing many tabs one by one uses extra model turns and context, and connecting to a Chrome instance with a massive number of open tabs can slow down or strain MCP session startup. [GitHub](https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/1921)

Are you trying to **organize research tabs** in your existing Chrome profile, or **automate tab workflows** inside an AI coding agent? Let me know your **setup or goal**, and I can suggest a cleaner approach.

**You:** can we use AppleScript + skill in claude code to get tab info for triaging ?

**AI Mode:**

==**Yes, using AppleScript inside a custom Claude Code Skill is a fast, lightweight way to pull open tab info for triaging on macOS.**== 

Because AppleScript queries Chrome directly over macOS Automation, it skips browser debugging overhead, avoids token bloat from full DOM snapshots, and grabs all open window/tab titles and URLs in a single shot. 

#### How It Works

- **AppleScript data extraction:** Your skill runs `osascript` via Claude Code's Bash tool to iterate over `windows` and `tabs` in `"Google Chrome"` and return clean JSON or tab-separated `window_index | tab_index | title | url`.
- **Optional page text:** If a title and URL are ambiguous, you can enable Chrome's **View > Developer > Allow JavaScript from Apple Events** to run `execute javascript "document.body.innerText.slice(0, 1000)"` on specific tabs.
- **Triage & cleanup:** Once Claude categorizes the tabs (e.g., *Keep*, *Read Later*, *Close*), AppleScript can also close unwanted tabs by URL or index—though it still cannot natively create Chrome UI Tab Groups.

#### Example `SKILL.md` Setup

Create `.claude/skills/triage-tabs/SKILL.md`: 

````markdown
---
name: triage-tabs
description: Fetch open Google Chrome tabs on macOS and categorize them for triaging.
---

Run this AppleScript via Bash to list all open Chrome windows and tabs:

```bash
osascript -e '
set output to ""
tell application "Google Chrome"
  set wIdx to 0
  repeat with w in windows
    set wIdx to wIdx + 1
    set tIdx to 0
    repeat with t in tabs of w
      set tIdx to tIdx + 1
      set output to output & wIdx & "\t" & tIdx & "\t" & (title of t) & "\t" & (URL of t) & linefeed
    end repeat
  end repeat
end tell
return output
'
```

Group the returned tabs by topic or intent, identify duplicates or stale tabs, and recommend which tabs to close, bookmark, or keep open. Ask for confirmation before closing any tabs.
````

#### Practical Caveats

- **macOS Automation permission:** The first time Claude Code runs `osascript`, macOS will prompt you to allow your terminal/IDE to control Google Chrome.
- **Tab Groups limitation:** Chrome's AppleScript dictionary exposes `windows` and `tabs`, not tab groups—if you want Claude to group tabs visually inside Chrome, you would pair this with a lightweight Chrome extension or Chrome's built-in AI tab organizer.

Would you like me to expand this skill to **automatically close or bookmark** triaged tabs, or add **page snippet extraction** for vague tab titles?
