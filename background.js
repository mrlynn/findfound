// Default search settings
const DEFAULT_SETTINGS = {
  caseSensitive: false,
  wholeWord: false,
  fuzzyMatch: false,
  autoScroll: true,
  highlightColor: "#ffff00"
};

// Initialize settings when extension is installed
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['searchSettings'], (result) => {
    if (!result.searchSettings) {
      chrome.storage.local.set({ searchSettings: DEFAULT_SETTINGS });
    }
  });
});

// Listen for keyboard shortcuts
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "toggle-search-bar") {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => chrome.runtime.sendMessage({ action: "toggleSearchBar" })
    });
  }
});

// Add browser action to make the extension easier to access
chrome.action = chrome.action || chrome.browserAction; // Compatibility with older Chrome versions

// Handle browser action click
if (chrome.action) {
  chrome.action.onClicked.addListener((tab) => {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => chrome.runtime.sendMessage({ action: "toggleSearchBar" })
    });
  });
}

// Listen for messages from content script
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // Handle saving settings
  if (message.action === "saveSettings") {
    chrome.storage.local.set({ searchSettings: message.settings }, () => {
      sendResponse({ success: true });
    });
    return true; // Required for async sendResponse
  }
  
  // Handle retrieving settings
  if (message.action === "getSettings") {
    chrome.storage.local.get(['searchSettings'], (result) => {
      sendResponse({ settings: result.searchSettings || DEFAULT_SETTINGS });
    });
    return true; // Required for async sendResponse
  }
});
  