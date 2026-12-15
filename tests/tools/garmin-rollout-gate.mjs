// Phase 9.4c.6 rollout gate: reads one garmin-personal `status` response (JSON) from stdin and exits 0 only when
// expAwardsEnabled, automaticExpAwardsEnabled and automaticExpAwardsActivationPending are all verifiably false.
// Usage: node --experimental-strip-types tests/tools/garmin-rollout-gate.mjs < status.json
// It never reads secrets; the status response contains no secret values.
import { evaluateGarminRolloutGate } from "../../shared/domain/exp/awardService.ts";

let input = "";
for await (const chunk of process.stdin) input += chunk;
let status;
try { status = JSON.parse(input); } catch { status = undefined; }
const result = evaluateGarminRolloutGate(status);
console.log(JSON.stringify(result));
process.exit(result.open ? 0 : 1);
