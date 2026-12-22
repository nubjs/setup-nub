// Fails when a step this action shares with nubjs/nub's setup-node differs from
// the one there. Each repository keeps its own copy, so a fix to one of these has
// to land in both. Comments are not compared, nor is how actions/cache is pinned.
//
//     node .github/compare-steps.mjs action.yml path/to/nub/setup-node/action.yml
import { readFileSync } from "node:fs";

const SHARED = [
  "Register problem matchers",
  "Resolve caching state",
  "Resolve cache paths",
  "Compute cache key",
  "Cache nub store",
];

function step(file, name) {
  const lines = readFileSync(file, "utf8").split("\n");
  const start = lines.indexOf(`    - name: ${name}`);
  if (start === -1) return undefined;
  const end = lines.findIndex((line, i) => i > start && /^ {4}- /.test(line));
  return lines
    .slice(start, end === -1 ? undefined : end)
    .filter((line) => !/^\s*(#|$)/.test(line))
    .map((line) => line.replace(/(uses: actions\/cache)@.*/, "$1"));
}

const [ours, theirs] = process.argv.slice(2);
let failed = false;
for (const name of SHARED) {
  const [a, b] = [step(ours, name), step(theirs, name)];
  if (!a || !b) {
    console.log(`::error::'${name}' is missing from ${a ? theirs : ours}; update SHARED in .github/compare-steps.mjs if that is deliberate`);
    failed = true;
    continue;
  }
  const only = (x, y) => x.filter((line) => !y.includes(line));
  if (a.join("\n") === b.join("\n")) continue;
  failed = true;
  console.log(`::error::'${name}' differs from nubjs/nub's setup-node; bring the two back together`);
  const [here, there] = [only(a, b), only(b, a)];
  for (const line of here) console.log(`  setup-nub   ${line}`);
  for (const line of there) console.log(`  setup-node  ${line}`);
  if (!here.length && !there.length) console.log("  the same lines, in a different order or number");
}
process.exit(failed ? 1 : 0);
