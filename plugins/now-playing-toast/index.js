openfy.on("trackChange", (track) => {
  if (!track) return;
  openfy.ui.notify(`Now playing: ${track.title} — ${track.artist}${track.bpm ? ` · ${Math.round(track.bpm)} BPM` : ""}`);
});
