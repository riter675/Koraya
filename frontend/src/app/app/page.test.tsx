import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppIndex from "./page";

const replace = vi.fn();
let orgs: { id: string }[] | undefined;
let session: { isPending: boolean; data?: { user?: { features?: { personalSpace?: boolean } } } };
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/features/organizations/useOrganization", () => ({ useOrganizations: () => ({ data: orgs, error: null, refetch: vi.fn() }) }));
vi.mock("@/features/session/useSession", () => ({ useSession: () => session }));

describe("/app entry", () => {
  beforeEach(() => { replace.mockReset(); });

  it("opens the first business organization, whatever the Personnel flag", () => {
    orgs = [{ id: "org-1" }];
    session = { isPending: false, data: { user: { features: { personalSpace: true } } } };
    render(<AppIndex />);
    expect(replace).toHaveBeenCalledWith("/app/org-1");
  });

  it("opens KORAYA Personnel for someone with no organization when the server turns it on", () => {
    orgs = [];
    session = { isPending: false, data: { user: { features: { personalSpace: true } } } };
    render(<AppIndex />);
    expect(replace).toHaveBeenCalledWith("/app/personnel");
  });

  it("keeps the creation page when Personnel is off (production)", () => {
    orgs = [];
    session = { isPending: false, data: { user: { features: { personalSpace: false } } } };
    render(<AppIndex />);
    expect(replace).toHaveBeenCalledWith("/app/organizations/new");
  });

  it("waits for the session before choosing, never guessing", () => {
    orgs = [];
    session = { isPending: true };
    render(<AppIndex />);
    expect(replace).not.toHaveBeenCalled();
  });
});
