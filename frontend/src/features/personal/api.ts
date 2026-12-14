import createClient from "openapi-fetch";
import { BFF_BASE, csrf, unwrap, type Schemas } from "@/lib/api/client";
import { losslessJson, type LosslessAmounts } from "@/lib/api/lossless-json";
import type { paths } from "@/lib/api/schema";

/**
 * The client every Personnel screen reads through. Same BFF, same CSRF header as the shared client, plus the lossless
 * JSON reader: a balance or a total beyond 2^53 − 1 (reachable by summing imported lines) keeps all its digits.
 * KORAYA Entreprise keeps the shared client, untouched.
 */
// fetch is looked up at call time (not captured at import), like the browser's own.
export const personalApi = createClient<paths>({ baseUrl: BFF_BASE, credentials: "same-origin", fetch: (request) => globalThis.fetch(request) });
personalApi.use(csrf, losslessJson);

/** Backend views as Personnel receives them: `…Minor` fields are a number or, beyond 2^53 − 1, a decimal string. */
export type PersonalSchemas = { [K in keyof Schemas]: LosslessAmounts<Schemas[K]> };

/** [unwrap] for [personalApi] calls, typed with what the lossless reader really returns. */
export const unwrapPersonal = <T,>(call: Promise<{ data?: T; error?: unknown; response: Response }>) =>
  unwrap(call) as Promise<LosslessAmounts<T>>;
