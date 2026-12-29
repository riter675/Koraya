import { describe, expect, it } from "vitest";
import { losslessJson, quoteUnsafeIntegers } from "./lossless-json";

const read = (text: string) => JSON.parse(quoteUnsafeIntegers(text));

describe("quoteUnsafeIntegers", () => {
  it("shows the defect it guards against: JSON.parse rounds integers beyond 2^53 − 1", () => {
    expect(JSON.parse("18014398509481983")).toBe(18014398509481984);
    expect(read("18014398509481983")).toBe("18014398509481983");
  });

  it("keeps every safe integer a number, up to ±(2^53 − 1) inclusive", () => {
    const text = '{"a":9007199254740991,"b":-9007199254740991,"c":0,"d":-1,"e":1000000000000000}';
    expect(quoteUnsafeIntegers(text)).toBe(text);
    expect(read(text)).toEqual({ a: 9007199254740991, b: -9007199254740991, c: 0, d: -1, e: 1e15 });
  });

  it("turns every integer beyond into its exact decimal string, both signs, up to the Long range", () => {
    const text = '{"a":9007199254740992,"b":-9007199254740992,"c":18014398509481983,"d":1000000000000000000,"e":9223372036854775807,"f":-9223372036854775808}';
    expect(read(text)).toEqual({
      a: "9007199254740992", b: "-9007199254740992", c: "18014398509481983",
      d: "1000000000000000000", e: "9223372036854775807", f: "-9223372036854775808",
    });
  });

  it("works in arrays, nested objects and with whitespace", () => {
    expect(read('[ 1 , {"x" : [ 18014398509481983 ,2]} ,\n-18014398509481983 ]')).toEqual([1, { x: ["18014398509481983", 2] }, "-18014398509481983"]);
  });

  it("never touches text inside strings, escaped quotes included, nor keys", () => {
    const text = '{"18014398509481983":"ref 18014398509481983","d":"a \\"18014398509481983\\" b\\\\","n":18014398509481983}';
    expect(read(text)).toEqual({ "18014398509481983": "ref 18014398509481983", d: 'a "18014398509481983" b\\', n: "18014398509481983" });
  });

  it("leaves decimals and exponents alone (they are not minor units)", () => {
    const text = '{"r":18014398509481983.5,"e":1e300,"f":-2.5E-3,"g":12345678901234567e2}';
    expect(quoteUnsafeIntegers(text)).toBe(text);
  });

  it("returns the very same text when there is nothing to change", () => {
    const text = '{"items":[{"amountMinor":-2500,"description":"Taxi","excluded":false,"note":null}]}';
    expect(quoteUnsafeIntegers(text)).toBe(text);
  });
});

describe("losslessJson middleware", () => {
  const run = (response: Response) =>
    (losslessJson.onResponse as (o: { response: Response }) => Promise<Response | undefined>)({ response });

  it("rewrites a JSON body and keeps status and headers", async () => {
    const res = await run(new Response('{"estimatedBalanceMinor":18014398509481983}', {
      status: 200, headers: { "content-type": "application/json", "content-length": "44", etag: '"3"' },
    }));
    expect(res!.status).toBe(200);
    expect(res!.headers.get("etag")).toBe('"3"');
    expect(res!.headers.get("content-length")).toBeNull();
    expect(await res!.json()).toEqual({ estimatedBalanceMinor: "18014398509481983" });
  });

  it("also reads problem+json error bodies", async () => {
    const res = await run(new Response('{"code":"X","status":422}', { status: 422, headers: { "content-type": "application/problem+json" } }));
    expect(res!.status).toBe(422);
    expect(await res!.json()).toEqual({ code: "X", status: 422 });
  });

  it("leaves non-JSON and empty responses to openapi-fetch", async () => {
    expect(await run(new Response("a,b", { headers: { "content-type": "text/csv" } }))).toBeUndefined();
    expect(await run(new Response(null, { status: 204 }))).toBeUndefined();
  });
});
