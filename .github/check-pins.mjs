// Fails when one of nubjs/nub's actions runs an outdated release of this one. They
// name it by commit and version, and nothing over there moves that line. A release
// has three days to arrive, so they may run any of the last three days' releases,
// or the newest one before those.
//
//     node .github/check-pins.mjs releases.json tags.json install/action.yml npm-ci/action.yml
import { readFileSync } from "node:fs";

const [releasesFile, tagsFile, ...actions] = process.argv.slice(2);
const json = (file) => JSON.parse(readFileSync(file, "utf8"));

const commits = new Map(json(tagsFile).map((tag) => [tag.name, tag.commit.sha]));
const releases = json(releasesFile).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
const lines = releases.map(({ tagName }) => `uses: nubjs/setup-nub@${commits.get(tagName)} # ${tagName}`);
const due = releases.findIndex(({ publishedAt }) => Date.now() - Date.parse(publishedAt) > 3 * 24 * 60 * 60 * 1000);
const allowed = lines.slice(0, due + 1);

let failed = false;
for (const file of actions) {
  const pin = readFileSync(file, "utf8").match(/^ *- (uses: nubjs\/setup-nub@.*)/m)?.[1].trim();
  if (allowed.includes(pin)) {
    console.log(`${file} has '${pin}'${pin === lines[0] ? "" : `, and ${releases[0].tagName} is out`}`);
    continue;
  }
  failed = true;
  console.log(`::error::nubjs/nub's ${file} has '${pin}'; change that line to '${lines[0]}'`);
}
process.exit(failed ? 1 : 0);
