// SPDX-License-Identifier: AGPL-3.0-only
// A Discover scene from YouTube Music (popular uploads of the last four months, when the server has
// a key) and Audius (when the listener has it on). SoundCloud's side is /soundcloud/scene/:slug,
// since its songs play in sessions of their own.
import { sceneBySlug } from "@openfy/shared";
import { notFound, route } from "@/server/http";
import { audiusFrom } from "@/server/services/sources";
import { audiusScene, youtubeScene } from "@/server/services/world";

export const GET = route<{ scene: string }>({ auth: "optional", limit: { name: "discover", max: 240, windowSec: 3600 } }, async ({ params, req }) => {
  const scene = sceneBySlug(params.scene);
  if (!scene) throw notFound("Scene");
  const [youtube, audius] = await Promise.all([
    youtubeScene(scene.slug).catch(() => ({ tracks: [], limited: false, failed: true })),
    audiusFrom(req) ? audiusScene(scene.slug).catch(() => null) : Promise.resolve(null),
  ]);
  return { scene, youtube, audius };
});
