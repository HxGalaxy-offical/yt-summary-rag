# YouTube Summary & Chat (RAG)

A Chrome extension (Manifest V3) that summarises a YouTube video and lets you ask questions about it. Answers come only from the transcript passages retrieved for each question.

## Features

- **Side panel UI:** opens from the toolbar icon and follows the video in the active tab.
- **Automatic transcript:** reads captions from YouTube, or from the page's open transcript panel if captions can't be fetched. A paste box is available as a last resort.
- **Summaries:** the summary appears first. Long videos are summarised from 8 evenly spaced sections, then merged.
- **Retrieval-augmented chat:** each question is embedded with the same model as the transcript chunks. The top 2 chunks by cosine similarity are sent to the LLM.
- **Transparency:** every answer has a "How this was answered" panel showing the question vector, the two chunks used, and their scores.
- **Fallbacks and caching:** if embeddings fail, keyword search keeps chat working. Summaries, chat history, and embeddings are cached per video.

## How it works

1. The content script on `youtube.com` fetches the captions for the current video.
2. The transcript is split into ~150-word chunks with a 25-word overlap.
3. Chunks are embedded in a Web Worker with `Xenova/all-MiniLM-L6-v2` (quantized) via Transformers.js. Nothing is sent to a server for embeddings.
4. For a question, the top 2 chunks by cosine similarity are retrieved.
5. Groq's chat model writes the summary and answers, using only the retrieved chunks for answers.

## Tech stack

- JavaScript (ES modules), Chrome Extensions API (side panel, storage, content scripts)
- [Transformers.js](https://huggingface.co/docs/transformers.js) (`@huggingface/transformers`)
- [Groq API](https://console.groq.com/) via the official `groq-sdk`
- esbuild for bundling

## Project structure

```
manifest.json          Extension manifest (MV3, CSP allows 'wasm-unsafe-eval')
panel.html             Side panel markup and styles
build.sh               Bundles everything into ./extension and zips it
src/
  background.js        Opens the side panel from the toolbar icon
  content.js           Reads YouTube captions / transcript panel
  panel.js             Side panel logic: cache, summaries, RAG chat, settings
  embed-worker.js      Web Worker running the embedding model
  lib/rag.js           Chunking, sectioning, cosine similarity, keyword fallback
icons/                 Extension icons
```

## Setup

Requirements: Node.js 18+ and npm.

```bash
npm install
./build.sh
```

This creates `extension/` and `yt-summary-rag-extension.zip`. The build also copies the ONNX Runtime WASM files into `extension/vendor/`, so nothing is loaded from a CDN.

## Load the extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder (the one containing `manifest.json`).
3. Open the extension's settings (⚙ in the side panel), paste a [Groq API key](https://console.groq.com/keys), click **Load models**, choose a model, and click **Save**.

## Usage

1. Open a YouTube video with captions, or open its transcript panel.
2. Click the extension icon to open the side panel.
3. Wait for the summary, then ask questions in the chat.

Notes:
- The first run downloads the embedding model (about 23 MB, quantized) from Hugging Face and caches it in the browser.
- Groq's free tier has per-minute token limits. The extension retries automatically when it hits them.
- Reload the YouTube tab after installing or updating the extension, so the content script is attached.

## Limitations

- YouTube changes its page markup and caption endpoints from time to time. If transcripts stop loading, the reader in `src/content.js` may need updating.
- Videos without captions or a transcript can't be summarised automatically. Use the paste box for those.
- Answers are only as good as the two retrieved chunks. Questions that need information from across the whole video may get incomplete answers.

## License

MIT (or choose your own).
