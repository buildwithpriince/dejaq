#!/usr/bin/env node
// Prints the CSP hashes Embarko's injected badge needs, read from the live page.
//
//   node scripts/badge-hashes.mjs                     (https://dejaq.embarko.app/)
//   node scripts/badge-hashes.mjs https://other-url/
//
// Compare the output with the hashes in our CSP meta tag (docs/BUILD-PROMPTS.md,
// Phase 2). If they differ, Embarko changed its badge: update the meta tag, or the
// badge stays blocked (the app itself keeps working).

import { createHash } from "node:crypto";

const url = process.argv[2] ?? "https://dejaq.embarko.app/";
const hash = (s) => "'sha256-" + createHash("sha256").update(s, "utf8").digest("base64") + "'";

const res = await fetch(url);
const html = await res.text();

const script = /<script>(\(function \(\) \{[\s\S]*?)<\/script>/.exec(html)?.[1];
if (!script) {
  console.error("no Embarko badge script found on the page");
  process.exit(1);
}
const cssLiteral = /<style>' \+ ("(?:[^"\\]|\\.)*")/.exec(script)?.[1];
const hostStyle = /HOST_STYLE = \[([\s\S]*?)\]\.map/.exec(script)?.[1];
if (!cssLiteral || !hostStyle) {
  console.error("badge found, but its shape changed: re-inspect it before trusting any hash");
  process.exit(1);
}
const css = JSON.parse(cssLiteral);
const attr = JSON.parse("[" + hostStyle.replace(/'/g, '"') + "]")
  .map((d) => d + " !important")
  .join(";");

console.log(`badge on ${url}`);
console.log(`  script-src  ${hash(script)}`);
console.log(`  style-src   ${hash(css)}`);
console.log(`  style attr  ${hash(attr)}   (needs 'unsafe-hashes')`);
