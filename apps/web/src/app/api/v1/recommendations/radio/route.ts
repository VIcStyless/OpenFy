// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy Radio: GET ?type=track|artist|genre|mood|dna&id=…&exclude=a,b,c&round=n
import { z } from "zod";
import { tracksByIds } from "@/server/dto";
import { route } from "@/server/http";
import { radio } from "@/server/services/recs";

const q = z.object({
  type: z.enum(["track", "artist", "genre", "mood", "dna"]),
  id: z.string().max(64).default("me"),
  exclude: z.string().max(4000).default(""),
  round: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const GET = route({ auth: "optional", limit: { name: "radio", max: 120, windowSec: 60 } }, async ({ req, user }) => {
  const p = q.parse(Object.fromEntries(req.nextUrl.searchParams));
  const exclude = p.exclude.split(",").filter(Boolean).slice(-150);
  const recs = await radio({ type: p.type, id: p.id }, user?.id ?? null, exclude, p.round);
  return { items: await tracksByIds(recs.map((r) => r.trackId), user?.id) };
});
