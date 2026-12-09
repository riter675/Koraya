import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { seal, unseal } from "@/lib/server/seal";

const key = randomBytes(32);

describe("sealed cookies", () => {
  it("round-trips a payload", () => {
    const v = { accessToken: "a", refreshToken: "r", accessExpiresAt: 1 };
    expect(unseal(seal(v, key), key)).toEqual(v);
  });
  it("hides the content", () => {
    expect(seal({ refreshToken: "very-secret-token" }, key)).not.toContain("very-secret");
  });
  it("uses a fresh IV each time", () => {
    expect(seal({ a: 1 }, key)).not.toBe(seal({ a: 1 }, key));
  });
  it("rejects tampering, another key and garbage", () => {
    const token = seal({ a: 1 }, key);
    const parts = token.split(".");
    const body = Buffer.from(parts[2]!, "base64url");
    body[0] = body[0]! ^ 1;
    parts[2] = body.toString("base64url");
    expect(unseal(parts.join("."), key)).toBeNull();
    expect(unseal(token, randomBytes(32))).toBeNull();
    expect(unseal("v1.x.y", key)).toBeNull();
    expect(unseal(undefined, key)).toBeNull();
  });
});
