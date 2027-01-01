// background.js — service worker
// Handles chrome.downloads on behalf of the newtab page, which cannot call
// chrome.downloads directly (it's only available in service workers / background).

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (message.type === "CREATE_AND_OPEN_NOTE") {
		const { filename, content, fileUrl } = message;

		// Encode content as a data URL so we don't need a blob URL
		// (blob URLs created in one context can't be used in another)
		const dataUrl = "data:text/markdown;charset=utf-8," + encodeURIComponent(content);

		chrome.downloads.download({
			url:      dataUrl,
			filename: filename,
			saveAs:   false
		}, (downloadId) => {
			if (chrome.runtime.lastError || !downloadId) {
				console.error("Download failed:", chrome.runtime.lastError);
				sendResponse({ success: false });
				return;
			}

			// Listen for completion then open the file
			const onChanged = (delta) => {
				if (delta.id === downloadId && delta.state?.current === "complete") {
					chrome.downloads.onChanged.removeListener(onChanged);
					chrome.tabs.create({ url: fileUrl });
					sendResponse({ success: true });
				}
				if (delta.id === downloadId && delta.state?.current === "interrupted") {
					chrome.downloads.onChanged.removeListener(onChanged);
					sendResponse({ success: false });
				}
			};
			chrome.downloads.onChanged.addListener(onChanged);
		});

		return true; // Keep message channel open for async sendResponse
	}
});