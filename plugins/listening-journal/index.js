// Listening Journal — stores a small per-day log in sandboxed plugin storage (never leaves the device).
const today = () => new Date().toISOString().slice(0, 10);
openfy.on("trackChange", async (track) => {
  if (!track) return;
  const key = "day:" + today();
  const list = (await openfy.storage.get(key)) || [];
  list.push({ t: Date.now(), title: track.title, artist: track.artist });
  await openfy.storage.set(key, list.slice(-200));
});
openfy.commands.register("journal-today", "Show today's journal", async () => {
  const list = (await openfy.storage.get("day:" + today())) || [];
  if (!list.length) return openfy.ui.notify("Nothing logged yet today.");
  const artists = new Set(list.map((x) => x.artist));
  const last = list[list.length - 1];
  openfy.ui.notify(`${list.length} tracks today from ${artists.size} artists. Last: ${last.title} — ${last.artist}`);
});
