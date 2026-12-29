"use client";

import { createContext, useContext } from "react";
import type { Role } from "@/lib/types";

/** The user's role for showing / hiding UI only. Every admin route still checks the role itself (lib/guard.ts). */
const RoleContext = createContext<Role>("viewer");
export const useRole = () => useContext(RoleContext);
export default function RoleProvider({ role, children }: { role: Role; children: React.ReactNode }) {
  return <RoleContext.Provider value={role}>{children}</RoleContext.Provider>;
}
