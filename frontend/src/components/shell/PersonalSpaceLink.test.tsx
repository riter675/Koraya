import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PersonalSpaceLink } from "./PersonalSpaceLink";

let session: { data?: { user?: { features?: { personalSpace?: boolean } } } };
vi.mock("@/features/session/useSession", () => ({ useSession: () => session }));

describe("PersonalSpaceLink", () => {
  it("leads to KORAYA Personnel when the backend offers it", () => {
    session = { data: { user: { features: { personalSpace: true } } } };
    render(<PersonalSpaceLink />);
    expect(screen.getByRole("link", { name: "Mon espace Personnel" })).toHaveAttribute("href", "/app/personnel");
  });

  it.each([
    ["Personnel is closed", { data: { user: { features: { personalSpace: false } } } }],
    ["the session is not known yet", {}],
  ])("shows nothing when %s", (_, value) => {
    session = value;
    render(<PersonalSpaceLink />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
