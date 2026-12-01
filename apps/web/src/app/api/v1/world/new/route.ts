// SPDX-License-Identifier: AGPL-3.0-only
// Latest tracks from followed Audius artists.
import { route } from "@/server/http";
import { newFromFollowed } from "@/server/services/world";

export const GET = route({ auth: "required" }, async ({ user }) => ({ items: await newFromFollowed(user.id) }));
