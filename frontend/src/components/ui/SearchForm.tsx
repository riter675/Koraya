"use client";
import { Search, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { cx } from "@/lib/cx";

/**
 * Search of a list whose query lives in the URL. At rest it is a short field; it takes its full width when it is used or holds
 * a text. It stays the same labelled field throughout, with a visible button as well as the Enter key. The text follows the
 * URL when it changes elsewhere (back button, reset), and emptying the field brings the whole list back.
 */
export function SearchForm({ value, onSearch, placeholder, label = "Rechercher", className }: {
  value: string; onSearch: (q: string) => void; placeholder: string; label?: string; className?: string;
}) {
  const [text, setText] = useState(value);
  const [known, setKnown] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  if (known !== value) { setKnown(value); setText(value); }
  const change = (next: string) => { setText(next); if (next === "" && value !== "") onSearch(""); };
  return (
    <form role="search" className={cx("k-search", className)} data-filled={text !== "" || undefined} onSubmit={(e) => { e.preventDefault(); onSearch(text.trim()); }}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <button type="submit" aria-label="Lancer la recherche" className="k-search-go"><Search aria-hidden className="size-4" /></button>
      <input ref={input} id={id} type="search" enterKeyHint="search" autoComplete="off" placeholder={placeholder} value={text} onChange={(e) => change(e.target.value)} />
      {text ? (
        <button type="button" aria-label="Vider le champ" className="k-search-clear" onClick={() => { change(""); input.current?.focus(); }}><X aria-hidden className="size-4" /></button>
      ) : null}
    </form>
  );
}
