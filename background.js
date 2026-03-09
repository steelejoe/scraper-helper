/**
 * scraper-helper — background service worker
 * Connects to a local WebSocket and executes JSON instructions.
 */

const DEFAULT_WS_URL = 'ws://127.0.0.1:8765';
const RECONNECT_INTERVAL_MS = 5000;
const KEEPALIVE_INTERVAL_MS = 20000;

let ws = null;
let reconnectTimer = null;
let keepaliveTimer = null;

async function getWsUrl() {
  const { wsUrl } = await chrome.storage.local.get({ wsUrl: DEFAULT_WS_URL });
  return wsUrl;
}

function clearTimers() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (keepaliveTimer) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
}

function scheduleReconnect() {
  clearTimers();
  reconnectTimer = setTimeout(connect, RECONNECT_INTERVAL_MS);
}

function sendToWebSocket(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

async function connect() {
  if (ws && ws.readyState === WebSocket.OPEN) return;

  const url = await getWsUrl();
  try {
    ws = new WebSocket(url);

    ws.onopen = () => {
      console.log('[scraper-helper] WebSocket connected to', url);
      clearTimers();
      keepaliveTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'keepalive' }));
        }
      }, KEEPALIVE_INTERVAL_MS);
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        handleCommand(message);
      } catch (e) {
        console.error('[scraper-helper] Invalid JSON:', e);
      }
    };

    ws.onclose = () => {
      console.log('[scraper-helper] WebSocket closed, reconnecting in', RECONNECT_INTERVAL_MS, 'ms');
      ws = null;
      clearTimers();
      scheduleReconnect();
    };

    ws.onerror = (err) => {
      console.error('[scraper-helper] WebSocket error:', err);
    };
  } catch (e) {
    console.error('[scraper-helper] Connect failed:', e);
    scheduleReconnect();
  }
}

async function handleCommand(message) {
  const { command, params = {} } = message;
  if (!command) {
    console.warn('[scraper-helper] Message missing "command"');
    return;
  }

  switch (command) {
    case 'load': {
      const url = params?.url;
      if (!url || typeof url !== 'string') {
        console.warn('[scraper-helper] "load" requires params.url');
        return;
      }
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      let tabId;
      if (tab?.id) {
        await chrome.tabs.update(tab.id, { url });
        tabId = tab.id;
      } else {
        const newTab = await chrome.tabs.create({ url });
        tabId = newTab.id;
      }

      const onComplete = new Promise((resolve) => {
        const listener = (id, info) => {
          if (id === tabId && info.status === 'complete') {
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
          }
        };
        chrome.tabs.onUpdated.addListener(listener);
      });

      await onComplete;

      try {
        const inlineImages = !!params?.inlineImages;
        const maxImagesToInline = params?.maxImagesToInline ?? 50;
        const maxBytesPerImage = params?.maxBytesPerImage ?? 5 * 1024 * 1024;

        let content = '';
        let imageErrors = undefined;

        if (inlineImages) {
          const results = await chrome.scripting.executeScript({
            target: { tabId },
            func: async (maxImages, maxBytes) => {
              let html = document.documentElement.outerHTML;
              const failedUrls = [];
              const imgs = Array.from(document.querySelectorAll('img'));
              let inlinedCount = 0;

              for (const img of imgs) {
                if (inlinedCount >= maxImages) break;
                const srcAttr = img.getAttribute('src');
                if (!srcAttr || srcAttr.startsWith('data:')) continue;

                try {
                  const absoluteUrl = img.src;
                  const resp = await fetch(absoluteUrl);
                  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                  const blob = await resp.blob();

                  if (blob.size > maxBytes) {
                    failedUrls.push(absoluteUrl);
                    continue;
                  }

                  const base64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(blob);
                  });

                  const targetQuote = `src="${srcAttr}"`;
                  if (html.includes(targetQuote)) {
                    html = html.replace(targetQuote, `src="${base64}"`);
                  } else {
                    html = html.replace(srcAttr, base64);
                  }
                  inlinedCount++;
                } catch (e) {
                  failedUrls.push(img.src || srcAttr);
                }
              }

              return { html, failedUrls };
            },
            args: [maxImagesToInline, maxBytesPerImage]
          });
          
          content = results?.[0]?.result?.html ?? '';
          const failed = results?.[0]?.result?.failedUrls;
          if (failed && failed.length > 0) {
            imageErrors = failed;
          }
        } else {
          const results = await chrome.scripting.executeScript({
            target: { tabId },
            func: () => document.documentElement.outerHTML
          });
          content = results?.[0]?.result ?? '';
        }

        const responsePayload = { command: 'load', success: true, content };
        if (imageErrors) {
          responsePayload.imageErrors = imageErrors;
        }
        sendToWebSocket(responsePayload);
      } catch (err) {
        const error = err?.message ?? String(err);
        sendToWebSocket({ command: 'load', success: false, error });
      }
      break;
    }
    default:
      console.warn('[scraper-helper] Unknown command:', command);
  }
}

chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(() => {
  connect();
});

connect();
