/** Human file size in French units (o, Ko, Mo), 1 Ko = 1024 o. Small files never read as "0 Ko". */
export function formatFileSize(bytes: number | null | undefined): string {
  const n = Math.max(0, Number(bytes ?? 0));
  if (n < 1024) return `${n.toLocaleString("fr-FR")} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString("fr-FR", { maximumFractionDigits: n < 10 * 1024 ? 1 : 0 })} Ko`;
  return `${(n / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}
