// Fails when a step this action shares with nubjs/nub's setup-node differs from
// the one there. Each repository keeps its own copy, so a fix to one of these has
// to land in both. Comments are not compared, nor is how actions/cache is pinned,
// nor what turns the shims on: they are off by default here and on by default there.
//
//     node .github/compare-steps.mjs action.yml path/to/nub/setup-node/action.yml
import { readFileSync } from "node:fs";

const SHARED = [
  "Resolve nub version",
  "Register problem matchers",
  "Resolve caching state",
  "Resolve cache paths",
  "Compute cache key",
  "Cache nub store",
  "Configure registry auth",
  "Provision Node",
  "Link package-manager shims",
];

// The first and last line of the part that is shared, in a step that is not shared
// whole: only this action has the `version` alias, and which Node is installed and
// put on PATH is each action's own.
const PART = {
  "Resolve nub version": ['if [ -n "$spec" ]; then', '} >> "$GITHUB_OUTPUT"'],
  "Provision Node": ['want="$NODE_VERSION"', 'if [ -n "$want" ]; then unset NODE_EXECUTABLE; fi'],
};

function step(file, name) {
  const lines = readFileSync(file, "utf8").split("\n");
  const start = lines.indexOf(`    - name: ${name}`);
  if (start === -1) return undefined;
  const end = lines.findIndex((line, i) => i > start && /^ {4}- /.test(line));
  let body = lines.slice(start, end === -1 ? undefined : end);
  if (PART[name]) {
    const [first, last] = PART[name].map((text) => body.findIndex((line) => line.trim() === text));
    if (first === -1 || last < first) return undefined;
    body = body.slice(first, last + 1);
  }
  return body
    .filter((line) => !/^\s*(#|$|if: inputs\.shim )/.test(line))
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
