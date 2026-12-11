const DEFAULT_SETTINGS = {
  enabled: true,
  blurMedia: true,
  hoverPeek: true,
  externalPrefix: true,
  disguiseTab: true,
  accountEmail: 'work@company.com.tw',
  recipientName: '目前使用者',
  tabTitle: '郵件 - Outlook',
  theme: 'outlook'
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.sync.get(Object.keys(DEFAULT_SETTINGS));
  const merged = { ...DEFAULT_SETTINGS, ...existing };
  await chrome.storage.sync.set(merged);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-outlook-mode') return;
  const { enabled = true } = await chrome.storage.sync.get(['enabled']);
  const nextEnabled = !enabled;
  await chrome.storage.sync.set({ enabled: nextEnabled });

  const tabs = await chrome.tabs.query({
    url: [
      'https://www.youtube.com/*'
    ]
  });
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'SETTINGS_UPDATED', settings: { enabled: nextEnabled } }).catch(() => {});
    }
  }
});
