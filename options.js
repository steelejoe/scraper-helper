const DEFAULT_WS_URL = 'ws://127.0.0.1:8765';

document.getElementById('save').addEventListener('click', async () => {
  const wsUrl = document.getElementById('wsUrl').value.trim() || DEFAULT_WS_URL;
  await chrome.storage.local.set({ wsUrl });
  document.getElementById('status').textContent = 'Saved. Reload the extension to use the new URL.';
});

chrome.storage.local.get({ wsUrl: DEFAULT_WS_URL }, ({ wsUrl }) => {
  document.getElementById('wsUrl').value = wsUrl;
});
