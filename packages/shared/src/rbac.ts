// SPDX-License-Identifier: AGPL-3.0-only
// Role-based access control. Enforced on the server; the client only uses it to hide UI.

export const ROLES = ["USER", "ARTIST", "MODERATOR", "ADMIN"] as const;
export type RoleName = (typeof ROLES)[number];

export const PERMISSIONS = [
  "admin:access",
  "users:read",
  "users:moderate", // suspend / reactivate
  "users:roles", // change roles
  "catalog:write", // create/edit artists, albums, tracks
  "catalog:publish", // publish / take down
  "uploads:create",
  "uploads:review",
  "reports:review",
  "logs:read",
  "system:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<RoleName, readonly Permission[]> = {
  USER: [],
  ARTIST: ["uploads:create"],
  MODERATOR: ["admin:access", "users:read", "users:moderate", "reports:review", "uploads:review", "logs:read", "system:read"],
  ADMIN: PERMISSIONS,
};

export function can(role: RoleName | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return MATRIX[role].includes(permission);
}

export function permissionsFor(role: RoleName): readonly Permission[] {
  return MATRIX[role];
}
