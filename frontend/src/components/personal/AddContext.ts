"use client";
import { createContext, useContext } from "react";

/** Opens the « Ajouter » sheet, which the shell owns, from an empty state. Null outside the shell: no button is then shown. */
export const AddContext = createContext<(() => void) | null>(null);
export const useOpenAdd = () => useContext(AddContext);
