(() => {
  // src/content.js
  (() => {
    const CAPTION_KEY = '"captionTracks":';
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    function extractJsonArray(src, key) {
      const i = src.indexOf(key);
      if (i < 0) return null;
      const start = src.indexOf("[", i + key.length);
      if (start < 0) return null;
      let depth = 0;
      let inStr = false;
      let esc = false;
      for (let j = start; j < src.length; j++) {
        const c = src[j];
        if (inStr) {
          if (esc) esc = false;
          else if (c === "\\") esc = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') inStr = true;
        else if (c === "[") depth++;
        else if (c === "]") {
          depth--;
          if (depth === 0) return src.slice(start, j + 1);
        }
      }
      return null;
    }
    function parseJson3(body) {
      const d = JSON.parse(body);
      return (d.events ?? []).filter((ev) => Array.isArray(ev.segs)).map((ev) => ev.segs.map((s) => s.utf8 ?? "").join("")).join(" ");
    }
    function parseXml(body) {
      const doc = new DOMParser().parseFromString(body, "text/xml");
      return [...doc.getElementsByTagName("text")].map((n) => n.textContent).join(" ");
    }
    function parseVtt(body) {
      return body.split("\n").filter((l) => l.trim() && !/^(WEBVTT|NOTE|Kind:|Language:)/.test(l) && !/-->/.test(l) && !/^\d+$/.test(l.trim())).join(" ").replace(/<[^>]+>/g, " ");
    }
    async function captionsFromTracks(tracks) {
      if (!tracks.length) return "";
      const track = tracks.find((t) => t.languageCode === "en" && t.kind !== "asr") || tracks.find((t) => t.languageCode === "en") || tracks[0];
      const attempts = [
        { fmt: "json3", parse: parseJson3 },
        { fmt: "srv3", parse: parseXml },
        { fmt: "vtt", parse: parseVtt },
        { fmt: null, parse: null }
        // raw baseUrl, format chosen by YouTube
      ];
      for (const { fmt, parse } of attempts) {
        const url = new URL(track.baseUrl);
        if (fmt) url.searchParams.set("fmt", fmt);
        let body = "";
        try {
          body = (await (await fetch(url.toString(), { credentials: "include" })).text()).trim();
        } catch {
          continue;
        }
        if (!body) continue;
        try {
          let text = parse ? parse(body) : body[0] === "{" ? parseJson3(body) : body[0] === "<" ? parseXml(body) : parseVtt(body);
          text = text.replace(/\s+/g, " ").trim();
          if (text) return text;
        } catch {
        }
      }
      return "";
    }
    const SEGMENT_SELECTORS = [
      "ytd-transcript-segment-renderer .segment-text",
      "transcript-segment-view-model .segment-text",
      "transcript-segment-view-model yt-formatted-string",
      '[class*="transcript-segment"] [class*="segment-text"]'
    ];
    function readPanelSegments() {
      for (const sel of SEGMENT_SELECTORS) {
        const nodes = [...document.querySelectorAll(sel)];
        if (nodes.length) {
          return nodes.map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
        }
      }
      const panel = [...document.querySelectorAll('ytd-engagement-panel-section-list-renderer, [target-id*="transcript"], ytd-transcript-renderer')].find(
        (p) => p.offsetHeight > 0 && /transcript/i.test(p.innerText || "") && (p.innerText || "").length > 50
      );
      if (!panel) return "";
      return panel.innerText.split("\n").map((l) => l.trim()).filter(
        (l) => l && !/^[\d:\s]+$/.test(l) && !/^(Transcript|Search transcript|Sync to video time|Close|More actions)$/i.test(l)
      ).join(" ").replace(/\s+/g, " ").trim();
    }
    function findShowTranscriptButton() {
      return [...document.querySelectorAll("button, tp-yt-paper-button, yt-button-shape button")].find(
        (b) => /show transcript/i.test(`${b.innerText || ""} ${b.getAttribute("aria-label") || ""}`)
      );
    }
    async function transcriptFromPage(videoId) {
      const currentId = new URL(location.href).searchParams.get("v");
      if (currentId !== videoId) return "";
      let text = readPanelSegments();
      if (text) return text;
      if (!findShowTranscriptButton()) {
        document.querySelector("#description-inline-expander #expand, tp-yt-paper-button#expand, #expand")?.click();
        await sleep(600);
      }
      const btn = findShowTranscriptButton();
      if (!btn) return "";
      btn.click();
      for (let i = 0; i < 40 && !readPanelSegments(); i++) await sleep(250);
      return readPanelSegments();
    }
    async function fetchTranscript(videoId) {
      const title = (document.title || "").replace(/\s*-\s*YouTube\s*$/, "").trim();
      const pageUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      const html = await (await fetch(pageUrl, { credentials: "include" })).text();
      const raw = extractJsonArray(html, CAPTION_KEY);
      const tracks = raw ? JSON.parse(raw) : [];
      let text = await captionsFromTracks(tracks);
      if (!text) text = await transcriptFromPage(videoId);
      if (!text) {
        throw Object.assign(
          new Error("No transcript could be read for this video. Make sure it is open in this tab; if it has no transcript, paste one manually."),
          { code: "NO_CAPTIONS" }
        );
      }
      return { title, text };
    }
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type !== "GET_TRANSCRIPT") return false;
      fetchTranscript(msg.videoId).then(
        (r) => sendResponse({ ok: true, ...r }),
        (err) => sendResponse({ ok: false, error: err.message || String(err), code: err.code || "" })
      );
      return true;
    });
  })();
})();
