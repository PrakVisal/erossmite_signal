// Who may change whom on the Users page. Used by the admin routes (the UI mirrors it to hide buttons).
import type { Role } from "./types";

export interface Actor { uid: string; owner: boolean }
export interface Target { id: string; role: Role; owner: boolean }

/** Manage = activate / deactivate / delete / change email / log out devices. Never the Owner, never yourself. */
export function canManage(a: Actor, t: Target): boolean {
  if (t.owner || t.id === a.uid) return false;
  return t.role === "viewer" || a.owner; // other admins: Owner only
}

/** Promote / demote: the Owner only, never the Owner row. */
export function canChangeRole(a: Actor, t: Target): boolean {
  return a.owner && !t.owner && t.id !== a.uid;
}

/** Email and devices: also allowed on your own row (the Owner included). */
export function canEditSelfOrManage(a: Actor, t: Target): boolean {
  return t.id === a.uid || canManage(a, t);
}

export const DENIED_OWNER = "The Owner is set by ADMIN_TELEGRAM_ID on the server and cannot be changed here.";
export const DENIED_ADMIN = "Only the Owner can change other admins.";
export const DENIED_SELF = "You cannot change your own role or status.";

export function denyReason(a: Actor, t: Target): string {
  if (t.owner) return DENIED_OWNER;
  if (t.id === a.uid) return DENIED_SELF;
  return DENIED_ADMIN;
}
