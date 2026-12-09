/** Choices offered in forms. The backend validates ISO codes; these lists only order what the region uses most. */
export const CURRENCIES = [
  { code: "XOF", label: "Franc CFA BCEAO (XOF)" },
  { code: "XAF", label: "Franc CFA BEAC (XAF)" },
  { code: "EUR", label: "Euro (EUR)" },
  { code: "USD", label: "Dollar US (USD)" },
  { code: "GHS", label: "Cedi ghanéen (GHS)" },
  { code: "NGN", label: "Naira nigérian (NGN)" },
] as const;

export const COUNTRIES = [
  { code: "TG", label: "Togo" }, { code: "BJ", label: "Bénin" }, { code: "BF", label: "Burkina Faso" },
  { code: "CI", label: "Côte d'Ivoire" }, { code: "GW", label: "Guinée-Bissau" }, { code: "ML", label: "Mali" },
  { code: "NE", label: "Niger" }, { code: "SN", label: "Sénégal" }, { code: "GH", label: "Ghana" },
  { code: "NG", label: "Nigeria" }, { code: "CM", label: "Cameroun" }, { code: "FR", label: "France" },
] as const;
