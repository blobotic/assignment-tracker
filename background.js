// Only the extension's own pages can request notes. Never accept a path or URL.
// Match your Chrome download folder. Use forward slashes and a trailing slash.
const notesDirectory = "C:/Papers/";
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    message?.type !== "CREATE_AND_OPEN_NOTE" ||
    sender.id !== chrome.runtime.id
  )
    return;
  navigator.locks
    .request("tracker-notes", () => openNote(message))
    .then(
      (filename) => respond({ success: true, filename }),
      (error) => respond({ success: false, error: error.message }),
    );
  return true;
});

async function openNote({ filename, content }) {
  if (
    !/^[a-z0-9_-]+(?: \(\d+\))?\.md$/i.test(filename) ||
    typeof content !== "string"
  ) {
    throw Error("Invalid note name or template");
  }
  const { knownFiles = [] } = await chrome.storage.local.get("knownFiles");
  if (!knownFiles.includes(filename)) {
    const id = await chrome.downloads.download({
      url: "data:text/markdown;charset=utf-8," + encodeURIComponent(content),
      filename,
      saveAs: false,
      conflictAction: "uniquify",
    });
    const download = await waitForDownload(id);
    const path = download.filename.replaceAll("\\", "/");
    if (
      !path.toLowerCase().startsWith(notesDirectory.toLowerCase()) ||
      path.slice(notesDirectory.length).includes("/")
    ) {
      throw Error(
        "Note saved to " +
          path +
          ". Check your download folder and the notesDirectory setting.",
      );
    }
    // If the original already existed, open it. Never overwrite an existing note.
    if (
      path.slice(notesDirectory.length).toLowerCase() !== filename.toLowerCase()
    ) {
      throw Error(
        "Chrome saved " +
          path +
          ". Check the existing note before trying again.",
      );
    }
    await chrome.storage.local.set({
      knownFiles: [...new Set([...knownFiles, filename])],
    });
  }
  await chrome.tabs.create({
    url: "file:///" + notesDirectory + encodeURIComponent(filename),
  });
  return filename;
}

function waitForDownload(id) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => finish(null, Error("Check Chrome downloads for the note.")),
      60000,
    );
    function finish(item, error) {
      clearTimeout(timer);
      chrome.downloads.onChanged.removeListener(changed);
      if (error) reject(error);
      else resolve(item);
    }
    async function check() {
      try {
        const [item] = await chrome.downloads.search({ id });
        if (item?.state === "complete") finish(item);
        else if (!item || item.state === "interrupted")
          finish(null, Error("Note download interrupted"));
      } catch (error) {
        finish(null, error);
      }
    }
    function changed(delta) {
      if (delta.id === id && delta.state) check();
    }
    chrome.downloads.onChanged.addListener(changed);
    // Fast data URLs can finish before the listener is attached.
    check();
  });
}
