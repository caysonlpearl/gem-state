import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { BEST_MATCH_MODEL } from "../../src/lib/best-match.ts";

const run = promisify(execFile);
const origin = "https://onbluebird.com";
const [planPath, outputPath, release] = process.argv.slice(2);
if (!planPath || !outputPath || !/^[\da-f-]{36}$/.test(release ?? ""))
  throw new Error(
    "Usage: node --experimental-strip-types scripts/best-match/capture.mjs PLAN OUTPUT DEPLOYMENT_ID",
  );
const plan = JSON.parse(await readFile(planPath, "utf8"));

async function capture({ name, domain, params }) {
  const url = new URL("/api/mobile/v1/search", origin);
  url.search = new URLSearchParams({ ...params, sort: "best_match" }).toString();
  for (let attempt = 0; attempt < 4; attempt++) {
    const { stdout } = await run("curl", ["-fsS", "--max-time", "18", "-D", "-", url.href], {
      maxBuffer: 3 * 1024 * 1024,
    });
    const boundary = stdout.lastIndexOf("\r\n\r\n");
    const headers = stdout.slice(0, boundary);
    const deployment = /^x-deployment-id:\s*psr2\.([\da-f-]{36})\./im.exec(headers)?.[1];
    const result = JSON.parse(stdout.slice(boundary + 4)).data;
    if (deployment !== release || result.feedModel !== BEST_MATCH_MODEL)
      throw new Error(
        `Release or baseline changed during capture (${name}). Start a fresh snapshot.`,
      );
    if (result.incomplete === false && result.items.length >= 5) {
      return {
        name,
        domain,
        params,
        deployment,
        capturedAt: new Date().toISOString(),
        model: result.feedModel,
        incomplete: false,
        items: result.items.slice(0, 10),
      };
    }
    await pause(750 * (attempt + 1));
  }
  // Thin or incomplete search sets are visible to the owner but are never
  // silently included as release evidence.
  console.error(`Skipped ${name}: fewer than five results or an incomplete source response.`);
}
const captures = [];
for (const entry of plan) {
  const value = await capture(entry);
  if (value) {
    captures.push(value);
    console.log(`${entry.domain} ${entry.name} ${value.items.length}`);
  }
}
await writeFile(outputPath, JSON.stringify(captures) + "\n", { flag: "wx", mode: 0o600 });
if (captures.length !== plan.length) process.exitCode = 2;
