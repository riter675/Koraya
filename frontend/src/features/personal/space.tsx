"use client";
import { createContext, useContext, type ReactNode } from "react";

export interface PersonalSpace {
  id: string;
  defaultCurrency: string;
}

/**
 * The space resolved by the server layout (never read from the URL, D5). Null until the person opens it (P3.1).
 * Every call made with this id is still authorized by the backend: the id alone grants nothing.
 */
const Ctx = createContext<{ space: PersonalSpace | null } | null>(null);

export function PersonalSpaceProvider({ space, children }: { space: PersonalSpace | null; children: ReactNode }) {
  return <Ctx.Provider value={{ space }}>{children}</Ctx.Provider>;
}

export function usePersonalSpace(): PersonalSpace | null {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePersonalSpace outside PersonalSpaceProvider");
  return c.space;
}

/** For screens that only exist once the space is open. */
export function useOpenSpace(): PersonalSpace {
  const space = usePersonalSpace();
  if (!space) throw new Error("The personal space is not open yet");
  return space;
}
