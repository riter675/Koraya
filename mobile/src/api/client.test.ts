/// <reference types="jest" />
import { session } from "@/auth/session";
import { ApiError } from "@/lib/errors/api-error";
import { api, authorizedFetch, unwrap } from "./client";

jest.mock("@/auth/session", () => ({
  session: { accessToken: jest.fn(async () => "old"), refresh: jest.fn(async () => "new") },
}));

const res = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("api client", () => {
  let fetchMock: jest.Mock;
  beforeEach(() => {
    jest.clearAllMocks();
    fetchMock = jest.fn();
    globalThis.fetch = fetchMock;
  });

  const authOf = (call: unknown[]) => {
    const [input, init] = call as [Request | string, RequestInit | undefined];
    return input instanceof Request ? input.headers.get("Authorization") : new Headers(init?.headers).get("Authorization");
  };

  it("adds the bearer token and returns data", async () => {
    fetchMock.mockResolvedValue(res(200, []));
    await expect(unwrap(api.GET("/api/v1/organizations"))).resolves.toEqual([]);
    expect(authOf(fetchMock.mock.calls[0])).toBe("Bearer old");
  });

  it("refreshes once and replays the request after a 401", async () => {
    fetchMock.mockResolvedValueOnce(res(401, { code: "UNAUTHORIZED" })).mockResolvedValueOnce(res(200, [{ id: "o1" }]));
    await expect(unwrap(api.GET("/api/v1/organizations"))).resolves.toEqual([{ id: "o1" }]);
    expect(session.refresh).toHaveBeenCalledTimes(1);
    expect(authOf(fetchMock.mock.calls[1])).toBe("Bearer new");
  });

  it("never sends a token to the sign-in endpoint", async () => {
    fetchMock.mockResolvedValue(res(200, { status: "AUTHENTICATED" }));
    await unwrap(api.POST("/api/v1/auth/login", { body: { email: "a@b.c", password: "x" } }));
    expect(authOf(fetchMock.mock.calls[0])).toBeNull();
    expect(session.accessToken).not.toHaveBeenCalled();
  });

  it("turns problem bodies into ApiError with the stable code", async () => {
    fetchMock.mockResolvedValue(res(403, { code: "FORBIDDEN", traceId: "t-1" }));
    const err = await unwrap(api.GET("/api/v1/organizations")).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 403, code: "FORBIDDEN", traceId: "t-1" });
  });

  it("retries uploads once after a 401, rebuilding the body", async () => {
    const init = jest.fn(() => ({ method: "POST", body: "payload" }));
    fetchMock.mockResolvedValueOnce(res(401, {})).mockResolvedValueOnce(res(201, { id: "r1" }));
    const r = await authorizedFetch("/api/v1/x", init);
    expect(r.status).toBe(201);
    expect(init).toHaveBeenCalledTimes(2);
    expect(authOf(fetchMock.mock.calls[1])).toBe("Bearer new");
  });
});
