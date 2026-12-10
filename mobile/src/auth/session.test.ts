/// <reference types="jest" />
import { session } from "./session";

const mockMemory = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
  getItemAsync: jest.fn(async (k: string) => mockMemory.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockMemory.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockMemory.delete(k)),
}));

const json = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, headers: new Headers(), json: async () => body }) as unknown as Response;

describe("session", () => {
  let fetchMock: jest.Mock;
  beforeEach(async () => {
    mockMemory.clear();
    fetchMock = jest.fn();
    globalThis.fetch = fetchMock;
    await session.expire();
  });

  it("keeps the refresh token in secure storage and the access token in mockMemory", async () => {
    await session.signIn({ accessToken: "a1", refreshToken: "r1", expiresIn: 900 });
    expect(mockMemory.get("koraya.refreshToken")).toBe("r1");
    expect([...mockMemory.values()]).not.toContain("a1");
    expect(await session.accessToken()).toBe("a1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shares one refresh between concurrent callers (a reused refresh token revokes the session)", async () => {
    await session.signIn({ accessToken: "a1", refreshToken: "r1", expiresIn: 10 }); // within the refresh margin
    let release!: () => void;
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => {
      release = () => resolve(json(200, { accessToken: "a2", refreshToken: "r2", expiresIn: 900 }));
    }));
    const calls = [session.accessToken(), session.accessToken(), session.refresh()];
    await new Promise((r) => setTimeout(r, 0));
    release();
    expect(await Promise.all(calls)).toEqual(["a2", "a2", "a2"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ refreshToken: "r1" });
    expect(mockMemory.get("koraya.refreshToken")).toBe("r2");
  });

  it("forgets the device session when the server refuses the refresh", async () => {
    await session.signIn({ accessToken: "a1", refreshToken: "r1", expiresIn: 10 });
    await session.setOrganization("org-1");
    fetchMock.mockResolvedValue(json(401, { code: "SESSION_EXPIRED" }));
    await expect(session.refresh()).rejects.toMatchObject({ status: 401 });
    expect(session.get().status).toBe("signedOut");
    expect(mockMemory.size).toBe(0);
  });

  it("keeps the session when only the network failed", async () => {
    await session.signIn({ accessToken: "a1", refreshToken: "r1", expiresIn: 10 });
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    await expect(session.refresh()).rejects.toMatchObject({ status: 0 });
    expect(session.get().status).toBe("signedIn");
    expect(mockMemory.get("koraya.refreshToken")).toBe("r1");
  });

  it("locks only when biometric unlock is on, and drops the access token", async () => {
    await session.signIn({ accessToken: "a1", refreshToken: "r1", expiresIn: 900 });
    session.lock();
    expect(session.get().status).toBe("signedIn");
    await session.setBiometricUnlock(true);
    session.lock();
    expect(session.get().status).toBe("locked");
    fetchMock.mockResolvedValue(json(200, { accessToken: "a3", refreshToken: "r3", expiresIn: 900 }));
    expect(await session.accessToken()).toBe("a3"); // the old access token is gone from mockMemory
  });
});
