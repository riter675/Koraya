"use client";
import { Search } from "lucide-react";
import { useState } from "react";
import { cx } from "@/lib/cx";
import { Button } from "./Button";
import { TextField } from "./Field";

/**
 * Search of a list whose query lives in the URL. The button is visible (not only the Enter key), the text follows the
 * URL when it changes elsewhere (back button, reset), and emptying the field brings the whole list back.
 */
export function SearchForm({ value, onSearch, placeholder, label = "Rechercher", className }: {
  value: string; onSearch: (q: string) => void; placeholder: string; label?: string; className?: string;
}) {
  const [text, setText] = useState(value);
  const [known, setKnown] = useState(value);
  if (known !== value) { setKnown(value); setText(value); }
  return (
    <form role="search" className={cx("flex max-w-xl items-end gap-2", className)} onSubmit={(e) => { e.preventDefault(); onSearch(text.trim()); }}>
      <TextField type="search" enterKeyHint="search" label={label} placeholder={placeholder} value={text} className="min-w-0 flex-1"
        onChange={(e) => { setText(e.target.value); if (e.target.value === "" && value !== "") onSearch(""); }} />
      <Button type="submit" variant="secondary" aria-label="Lancer la recherche" className="px-3.5"><Search aria-hidden className="size-4" /></Button>
    </form>
  );
}
