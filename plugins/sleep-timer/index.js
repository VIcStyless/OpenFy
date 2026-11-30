// Sleep Timer — example OpenFy plugin. Runs in a sandbox; talks to OpenFy only via `openfy`.
let timer = null;
function arm(minutes) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    openfy.player.pause();
    openfy.ui.notify("Good night — playback paused.");
    timer = null;
  }, minutes * 60 * 1000);
  openfy.ui.notify(`Sleeping in ${minutes} minutes.`);
}
openfy.commands.register("sleep-15", "Sleep in 15 minutes", () => arm(15));
openfy.commands.register("sleep-30", "Sleep in 30 minutes", () => arm(30));
openfy.commands.register("sleep-60", "Sleep in 60 minutes", () => arm(60));
openfy.commands.register("sleep-cancel", "Cancel sleep timer", () => {
  if (timer) clearTimeout(timer);
  timer = null;
  openfy.ui.notify("Sleep timer cancelled.");
});
