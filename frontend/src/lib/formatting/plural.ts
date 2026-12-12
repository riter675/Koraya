/** "0 élément", "1 élément", "3 éléments": French puts 0 and 1 in the singular. */
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${Math.abs(n) <= 1 ? one : many}`;
}
