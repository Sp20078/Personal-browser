
## AI assistant

The ✦ button in the toolbar opens the assistant side panel. It can summarize the active page, list key points, explain the page simply, summarize selected text, compare all open tabs and answer a question about the page. Page text goes to the provider you choose only when you ask.

Click ⚙ in the panel to set up a provider:

| Provider | Key | Address |
| --- | --- | --- |
| OpenAI | Yes | Fixed (`https://api.openai.com/v1`) |
| OpenRouter | Yes | Fixed (`https://openrouter.ai/api/v1`) |
| Ollama (local) | No | Fixed (`http://127.0.0.1:11434/v1`) |
| Custom OpenAI-compatible | Optional | An `https://` address, or `http://localhost` |

- The AI settings (provider, model, address) are saved in `orbit-store.json` in Electron's user data folder. The file has a schema version, and old files are upgraded on load. A file that cannot be read is kept as `orbit-store.json.broken` and Orbit starts with a fresh store.
- The API key stays in the Electron main process, in `orbit-ai-key.json`. When the system key store is available, Electron's `safeStorage` encrypts it. Web pages, the chat and the store file never contain the key.
- Page text is read in the main process, cut to about 12,000 characters, and sent with a system prompt that marks page text as untrusted data (so text on a page cannot give the AI orders). The page title and URL go with it so answers can name their source.
- Chat history stays in memory for the current run only. Nothing from the chat is saved.
- Limits: answers can be wrong. Sites without readable text (canvas apps, PDFs, most video pages) give no summary yet. The assistant needs the desktop app; the web preview only shows a hint.
- Files: `lib/store-core.js`, `lib/ai-core.js`, `lib/assistant-ui.js`, `electron/store.cjs`, `electron/ai.cjs`. Tests: `tests/store.test.cjs`, `tests/ai-provider.test.cjs`, `tests/ai-core.test.cjs`, `tests/ai-ui.test.cjs`.
