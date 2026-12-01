// SPDX-License-Identifier: AGPL-3.0-only
// Re-mounts on every navigation, so each page gets a short entrance animation.
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
