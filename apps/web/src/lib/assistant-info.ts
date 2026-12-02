"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// Whether this server offers the music assistant (kept apart from the chat, which loads on demand).
import { useApi } from "./api";

export interface AssistantInfo { enabled: boolean; perUserPerDay: number; userLeft?: number; totalLeft?: number }

export const useAssistantInfo = () => useApi<AssistantInfo>("assistant", { revalidateOnMount: true });
