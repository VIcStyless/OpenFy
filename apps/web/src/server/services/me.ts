// SPDX-License-Identifier: AGPL-3.0-only
import "server-only";
import { prisma } from "@openfy/database";
import { DEFAULT_SETTINGS, permissionsFor, type MeDTO, type RoleName, type UserSettings } from "@openfy/shared";
import { toPublicUser } from "../dto";

export async function meDto(userId: string): Promise<MeDTO> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { _count: { select: { followers: true, following: true } } } });
  return {
    ...toPublicUser(u),
    email: u.email,
    followers: u._count.followers,
    following: u._count.following,
    showActivity: u.showActivity,
    settings: { ...DEFAULT_SETTINGS, ...(u.settings as Partial<UserSettings>) },
    permissions: [...permissionsFor(u.role as RoleName)],
  };
}
