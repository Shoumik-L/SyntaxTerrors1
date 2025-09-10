md
# YouTube Study Mode

A Chrome/Edge extension (Manifest V3) that turns YouTube into a distraction‑free, study‑optimized experience and lets you take timestamped notes synced to the video.

## ✨ Features
- Hide recommendations, shorts, comments, promos
- Notes panel with timestamps; click to seek
- Search, edit, delete notes
- Export to Markdown or JSON
- Context menu: add note from text selection

## 🚀 Install (Unpacked)
1. Download this folder
2. Go to `chrome://extensions` → enable **Developer mode**
3. Click **Load unpacked** → pick this folder
4. Open any YouTube video → open the extension popup → **Enable Study Mode**

## 🧠 How It Works
- A content script toggles a CSS class that hides distracting elements and injects a notes sidebar.
- Notes are stored in `chrome.storage.local` under `ysm_<videoId>`.
- The panel uses the `<video>` element's `currentTime` for timestamps; seeking is handled by setting `currentTime`.

## 🛠️ Dev Notes
- Tested on desktop YouTube; mobile m.youtube has limited selectors.
- If YouTube changes DOM/IDs, update selectors in `src/styles.css`.
- Permissions are minimal: `storage`, `contextMenus`, and host permissions for youtube.com.

## 📤 Export
- Markdown: `# Title` + list of `- [mm:ss] Note`
- JSON: full doc with `videoId`, `url`, `title`, and `notes[]`

## 🔐 Privacy
All notes stay in your browser's local storage. No network requests.


---

## Nice-to-haves (future work)

* Options page for custom hide list & keyboard shortcuts
* Folder/tag system + global notes manager
* Sync to cloud providers (opt‑in)
* AI summaries/flashcards built from notes
* Firefox build (manifest_version: 2 polyfills or MV3 when supported)

---

## Quick Git Commands (optional)

bash
git init
git add .
git commit -m "feat: initial YouTube Study Mode extension (MV3)"