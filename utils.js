// src/utils.js
export function formatTime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s]
    .map((v, i) => (i === 0 ? String(v) : String(v).padStart(2, "0")))
    .filter((v, i) => i === 0 ? (v !== "0") : true)
    .join(":");
}

export function toMarkdown(doc) {
  const title = doc.title || doc.videoId || "YouTube Video";
  const lines = [
    `# ${title}`,
    doc.url ? `URL: ${doc.url}` : "",
    "",
    "## Notes",
    ...doc.notes.map(n => `- [${formatTime(n.t)}] ${n.text}`)
  ];
  return lines.filter(Boolean).join("\n");
}