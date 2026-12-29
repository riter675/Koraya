import { describe, expect, it } from "vitest";
import { closePhraseMatches, initials, maskEmail, normalizeCode } from "./profile";

describe("profile helpers (P3.6)", () => {
  it("draws two initials, else the e-mail's first letter", () => {
    expect(initials("ama", "kouassi", "a@x.tg")).toBe("AK");
    expect(initials("Élodie", "", "e@x.tg")).toBe("É");
    expect(initials("", "", "zoe@x.tg")).toBe("Z");
    expect(initials(null, undefined, null)).toBe("?");
  });

  it("hides the e-mail's local part but its first letter, keeps the domain", () => {
    expect(maskEmail("ama.kouassi@exemple.tg")).toBe("a•••@exemple.tg");
    expect(maskEmail("x@y")).toBe("x•••@y");
    expect(maskEmail("not-an-address")).toBe("•••");
    expect(maskEmail(undefined)).toBe("");
  });

  it("accepts the closing phrase in any case, spaces around ignored, nothing else", () => {
    expect(closePhraseMatches("  fermer mon compte ")).toBe(true);
    expect(closePhraseMatches("FERMER MON COMPTE.")).toBe(false);
    expect(closePhraseMatches("FERMER")).toBe(false);
  });

  it("drops spaces from a code, keeps a recovery code's dash", () => {
    expect(normalizeCode(" 123 456 ")).toBe("123456");
    expect(normalizeCode("abcd-efgh")).toBe("abcd-efgh");
  });
});
