import { createContext } from "react-router";
import type { SessionUser } from "./auth.server";

export type Cf = { env: Env; ctx: ExecutionContext };
export const cfContext = createContext<Cf>();
export const userContext = createContext<SessionUser | null>(null);
