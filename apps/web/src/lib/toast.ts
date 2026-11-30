"use client";
import { create } from "zustand";

export interface Toast { id: number; text: string; tone: "info" | "error" | "success"; title?: string; action?: { label: string; onClick: () => void } }

interface ToastState { toasts: Toast[]; push: (t: Omit<Toast, "id">) => void; dismiss: (id: number) => void }

let seq = 0;
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (t) => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.tone === "error" ? 6000 : 3800);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

export const toast = {
  info: (text: string, extra?: Partial<Toast>) => useToasts.getState().push({ text, tone: "info", ...extra }),
  success: (text: string, extra?: Partial<Toast>) => useToasts.getState().push({ text, tone: "success", ...extra }),
  error: (e: unknown) => useToasts.getState().push({ text: e instanceof Error ? e.message : String(e), tone: "error" }),
};
