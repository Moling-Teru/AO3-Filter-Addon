/**
 * AO3 Work Search Browser Extension - Background Service Worker
 */

chrome.runtime.onInstalled.addListener((details) => {
  console.log('[AO3 Filter Extension] Extension installed successfully.');
  if (details.reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
  }
});
