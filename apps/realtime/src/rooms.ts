// SPDX-License-Identifier: AGPL-3.0-only
// Pure room state machine (no I/O) — easy to unit test.
import { randomUUID } from "node:crypto";
import { ROOM_REACTIONS, type RoomMember, type RoomQueueItem, type RoomState } from "@openfy/shared";

export interface TrackInfo { id: string; title: string; artistName: string; coverUrl: string; durationMs: number }

export const LIMITS = { queue: 100, chat: 50, chatText: 300, members: 50 };
export const REACTIONS = ROOM_REACTIONS;

export class Room {
  state: RoomState;
  private timer: ReturnType<typeof setTimeout> | null = null;
  emptySince: number | null = null;
  /** Members the host removed: they can't come back while the room exists. */
  private banned = new Set<string>();

  constructor(code: string, name: string, hostId: string, private onChange: (r: Room) => void, private now = () => Date.now()) {
    this.state = { code, name, hostId, members: [], queue: [], current: null, everyoneControls: false, chat: [] };
  }

  canControl(userId: string) {
    return userId === this.state.hostId || this.state.everyoneControls;
  }

  join(m: Omit<RoomMember, "isHost">) {
    if (this.banned.has(m.userId)) throw new Error("The host removed you from this room");
    if (this.state.members.some((x) => x.userId === m.userId)) return;
    if (this.state.members.length >= LIMITS.members) throw new Error("This room is full");
    this.state.members.push({ ...m, isHost: m.userId === this.state.hostId });
    this.emptySince = null;
  }

  leave(userId: string) {
    this.state.members = this.state.members.filter((m) => m.userId !== userId);
    if (!this.state.members.length) this.emptySince = this.now();
  }

  positionMs(): number {
    const c = this.state.current;
    if (!c) return 0;
    return c.playing ? c.positionMs + (this.now() - c.startedAt) : c.positionMs;
  }

  add(track: TrackInfo, userId: string): RoomQueueItem {
    if (this.state.queue.length >= LIMITS.queue) throw new Error("The queue is full");
    if (this.state.queue.some((q) => q.trackId === track.id)) throw new Error("That track is already queued");
    const item: RoomQueueItem = {
      id: randomUUID(), trackId: track.id, title: track.title, artistName: track.artistName, coverUrl: track.coverUrl,
      durationMs: track.durationMs, addedBy: userId, votes: [userId], addedAt: this.now(),
    };
    this.state.queue.push(item);
    this.sortQueue();
    if (!this.state.current) this.advance();
    return item;
  }

  vote(itemId: string, userId: string) {
    const item = this.state.queue.find((q) => q.id === itemId);
    if (!item) throw new Error("Queue item not found");
    item.votes = item.votes.includes(userId) ? item.votes.filter((v) => v !== userId) : [...item.votes, userId];
    this.sortQueue();
  }

  remove(itemId: string, userId: string) {
    const item = this.state.queue.find((q) => q.id === itemId);
    if (!item) return;
    if (item.addedBy !== userId && !this.canControl(userId)) throw new Error("Only the host or the person who added it can remove this");
    this.state.queue = this.state.queue.filter((q) => q.id !== itemId);
  }

  play(userId: string) {
    this.requireControl(userId);
    const c = this.state.current;
    if (!c || c.playing) return;
    c.startedAt = this.now();
    c.playing = true;
    this.schedule();
  }

  pause(userId: string) {
    this.requireControl(userId);
    const c = this.state.current;
    if (!c || !c.playing) return;
    c.positionMs = this.positionMs();
    c.playing = false;
    this.clearTimer();
  }

  seek(userId: string, positionMs: number) {
    this.requireControl(userId);
    const c = this.state.current;
    if (!c) return;
    c.positionMs = Math.max(0, Math.min(positionMs, c.durationMs - 500));
    c.startedAt = this.now();
    this.schedule();
  }

  skip(userId: string) {
    this.requireControl(userId);
    this.advance();
  }

  setEveryoneControls(userId: string, on: boolean) {
    if (userId !== this.state.hostId) throw new Error("Only the host can change room settings");
    this.state.everyoneControls = on;
  }

  chat(userId: string, username: string, text: string) {
    const clean = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, LIMITS.chatText);
    if (!clean) return;
    this.state.chat.push({ id: randomUUID(), userId, username, text: clean, at: this.now() });
    if (this.state.chat.length > LIMITS.chat) this.state.chat.splice(0, this.state.chat.length - LIMITS.chat);
  }

  /** Host only: removes a member and keeps them out while the room exists. */
  kick(byUserId: string, targetUserId: string) {
    if (byUserId !== this.state.hostId) throw new Error("Only the host can remove people");
    if (targetUserId === byUserId) throw new Error("You can't remove yourself");
    if (!this.state.members.some((m) => m.userId === targetUserId)) throw new Error("That person isn't in the room");
    this.banned.add(targetUserId);
    this.leave(targetUserId);
  }

  /** Host only: hands the room over to another member. */
  transferHost(byUserId: string, targetUserId: string) {
    if (byUserId !== this.state.hostId) throw new Error("Only the host can hand over the room");
    if (!this.state.members.some((m) => m.userId === targetUserId)) throw new Error("That person isn't in the room");
    this.state.hostId = targetUserId;
    this.state.members = this.state.members.map((m) => ({ ...m, isHost: m.userId === targetUserId }));
  }

  /** The host can delete any message; members can delete their own. */
  deleteMessage(byUserId: string, messageId: string) {
    const msg = this.state.chat.find((c) => c.id === messageId);
    if (!msg) throw new Error("Message not found");
    if (msg.userId !== byUserId && byUserId !== this.state.hostId) throw new Error("You can only delete your own messages");
    this.state.chat = this.state.chat.filter((c) => c.id !== messageId);
  }

  /** Validates a reaction from a member; returns what to broadcast. */
  react(userId: string, username: string, emoji: string) {
    if (!this.state.members.some((m) => m.userId === userId)) throw new Error("Join the room to react");
    if (!(REACTIONS as readonly string[]).includes(emoji)) throw new Error("Unknown reaction");
    return { id: randomUUID(), userId, username, emoji, at: this.now() };
  }

  /** Moves the most-voted queue item into "now playing". */
  advance() {
    this.clearTimer();
    const next = this.state.queue.shift();
    this.state.current = next ? { ...next, startedAt: this.now(), positionMs: 0, playing: true } : null;
    if (this.state.current) this.schedule();
  }

  dispose() { this.clearTimer(); }

  private requireControl(userId: string) {
    if (!this.canControl(userId)) throw new Error("Only the host controls playback in this room");
  }

  private sortQueue() {
    this.state.queue.sort((a, b) => b.votes.length - a.votes.length || a.addedAt - b.addedAt);
  }

  private schedule() {
    this.clearTimer();
    const c = this.state.current;
    if (!c || !c.playing) return;
    const remaining = Math.max(0, c.durationMs - this.positionMs());
    this.timer = setTimeout(() => {
      this.advance();
      this.onChange(this);
    }, remaining + 250);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
