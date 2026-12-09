import next from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default [
  ...next,
  ...nextTs,
  { ignores: [".next/**", "node_modules/**", "src/lib/api/schema.d.ts", "playwright-report/**", "test-results/**"] },
  {
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Raw HTML injection is not allowed." },
      ],
      "no-restricted-globals": ["error", { name: "localStorage", message: "Never store session data in web storage." },
        { name: "sessionStorage", message: "Never store session data in web storage." }],
    },
  },
];
