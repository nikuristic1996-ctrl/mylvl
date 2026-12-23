// B-5 budget simulation runner (see tests/support/b5Simulation.mjs). Fixed inputs; prints the summary per set.
//   node --experimental-strip-types tests/tools/peki-b5-simulation.mjs           summary + comparison with the fixture
//   node --experimental-strip-types tests/tools/peki-b5-simulation.mjs --write   rewrites tests/fixtures/peki-b5-simulation.json
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { runB5Simulation } from "../support/b5Simulation.mjs";

const FILE = new URL("../fixtures/peki-b5-simulation.json", import.meta.url);
const result = runB5Simulation();
console.log(JSON.stringify(result.summary, null, 1));
if (process.argv.includes("--write")) {
  writeFileSync(FILE, JSON.stringify(result, null, 1) + "\n");
  console.log("written", result.rows.length, "cases");
} else if (existsSync(FILE)) {
  const same = JSON.stringify(JSON.parse(readFileSync(FILE, "utf8"))) === JSON.stringify(result);
  console.log(same ? "identical to the fixture" : "DIFFERS from the fixture");
  if (!same) process.exit(1);
}
