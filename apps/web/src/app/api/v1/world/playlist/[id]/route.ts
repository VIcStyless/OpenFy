// SPDX-License-Identifier: AGPL-3.0-only
import { route } from "@/server/http";
import { playlist } from "@/server/services/world";

export const GET = route<{ id: string }>({ scope: "read", limit: { name: "world", max: 600, windowSec: 3600 } }, async ({ params }) => playlist(params.id));
