import type { ReactNode } from "react";
import { SiteFooter } from "@/features/site/SiteFooter";

/** The public site always shows the brand as designed, whatever theme the visitor picked in the workspace. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="signature" className="relative overflow-x-clip bg-canvas text-ink">
      {children}
      <SiteFooter />
    </div>
  );
}
