// SPDX-License-Identifier: AGPL-3.0-only
// Latest songs from followed artists (YouTube channels; Audius artists too when Audius is on).
import { route } from "@/server/http";
import { audiusFrom } from "@/server/services/sources";
import { newFromFollowed } from "@/server/services/world";

export const GET = route({ auth: "required" }, async ({ req, user }) => ({ items: await newFromFollowed(user.id, { audius: audiusFrom(req) }) }));
