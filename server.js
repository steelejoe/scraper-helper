/**
 * Example WebSocket server for testing scraper-helper.
 * Run: npm install ws && node server.js
 * Then load the extension and ensure it connects to ws://127.0.0.1:8765
 */

const WebSocket = require('ws');
const wss = new WebSocket.Server({ port: 8765 });

wss.on('connection', (ws) => {
  console.log('Extension connected');
  ws.on('message', (data) => {
    const text = data.toString();
    try {
      const msg = JSON.parse(text);
      if (msg.command === 'load') {
        if (msg.success && msg.content != null) {
          console.log('Load response (content):\n' + msg.content);
          if (msg.imageErrors) {
            console.log('Image errors:\n' + msg.imageErrors.join('\n'));
          }
        } else if (!msg.success && msg.error != null) {
          console.log('Load response (failure):\n' + msg.error);
        } else {
          console.log('Load response:\n' + text);
        }
      } else {
        console.log('From extension:', text);
      }
    } catch {
      console.log('From extension:\n' + text);
    }
  });
  // Example: send a load command after 1 second
  setTimeout(() => {
    ws.send(JSON.stringify({ command: 'load', params: { url: 'https://google.com', inlineImages: true } }));
  }, 1000);
});

console.log('WebSocket server on ws://127.0.0.1:8765');
