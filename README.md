# scraper-helper

Chrome extension that connects to a local WebSocket and runs JSON instructions (e.g. load a URL in the active tab).

## Setup

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this folder (`scraper-helper`).
4. (Optional) Right-click the extension → **Options** to set the WebSocket URL (default: `ws://127.0.0.1:8765`).

## Requirements

- Chrome 116+ (for WebSocket in the extension service worker).

## How it works

- The extension connects to the configured WebSocket URL when Chrome starts or the extension is installed.
- If the connection drops, it tries to reconnect every 5 seconds.
- It sends a keepalive message every 20 seconds to keep the connection and service worker active.
- When it receives a JSON message with a `command` (and optional `params`), it runs the matching handler.

## Instruction format

JSON object with `command` and optional `params`:

```json
{ "command": "load", "params": { "url": "https://www.foo.com" } }
```

### Supported commands

| Command | Params | Description |
|--------|--------|-------------|
| `load` | `url` (string)<br>`inlineImages` (boolean, optional)<br>`maxImagesToInline` (number, optional)<br>`maxBytesPerImage` (number, optional) | Navigates the active tab to `url`. If no active tab, opens a new tab. If `inlineImages` is true, images are fetched and converted to data URIs within the returned HTML string (up to `maxImagesToInline`, default 50; and `maxBytesPerImage`, default 5MB). Returns `{ command: 'load', success: true, content, imageErrors?: string[] }`. |

## Example: local WebSocket server

To test, run a small server that sends a `load` instruction. Example with Node:

```bash
npm init -y && npm install ws
```

```javascript
// server.js
const WebSocket = require('ws');
const wss = new WebSocket.Server({ port: 8765 });

wss.on('connection', (ws) => {
  console.log('Extension connected');
  ws.on('message', (data) => console.log('From extension:', data.toString()));
  // Send a load command after 1 second
  setTimeout(() => {
    ws.send(JSON.stringify({ command: 'load', params: { url: 'https://example.com' } }));
  }, 1000);
});

console.log('WebSocket server on ws://127.0.0.1:8765');
```

Run with: `node server.js`, then reload the extension or open a new tab so it connects.

## License

MIT
