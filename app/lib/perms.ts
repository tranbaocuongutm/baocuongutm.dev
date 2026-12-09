// Phân quyền theo vai trò — dùng chung cho server (bắt buộc) và client (ẩn/hiện giao diện).
export const ROLES = ["owner", "admin", "editor", "author", "sales", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export type Perm =
  | "dashboard" | "posts.read" | "posts.write" | "posts.write_own" | "posts.publish" | "posts.delete"
  | "posters.write" | "pages.write" | "pages.publish" | "media.write" | "crm.read" | "crm.write" | "themes.write" | "modules.write"
  | "settings.write" | "users.manage" | "tokens.manage" | "audit.read" | "ai.use";

const ALL: Perm[] = [
  "dashboard", "posts.read", "posts.write", "posts.write_own", "posts.publish", "posts.delete",
  "posters.write", "pages.write", "pages.publish", "media.write", "crm.read", "crm.write", "themes.write", "modules.write",
  "settings.write", "users.manage", "tokens.manage", "audit.read", "ai.use",
];

export const ROLE_PERMS: Record<Role, Perm[]> = {
  owner: ALL,
  admin: ALL,
  editor: ["dashboard", "posts.read", "posts.write", "posts.write_own", "posts.publish", "posts.delete", "posters.write", "pages.write", "pages.publish", "media.write", "crm.read", "ai.use"],
  author: ["dashboard", "posts.read", "posts.write_own", "media.write", "ai.use"],
  sales: ["dashboard", "crm.read", "crm.write", "ai.use"],
  viewer: ["dashboard", "posts.read", "crm.read"],
};

export const can = (role: Role | undefined | null, perm: Perm) => !!role && ROLE_PERMS[role]?.includes(perm);

// Phạm vi cho API token
export const SCOPES = ["content:read", "content:write", "crm:read", "crm:write", "media:write", "ai:use"] as const;
export type Scope = (typeof SCOPES)[number];
