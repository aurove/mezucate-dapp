import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { DAPP_ROOT, logLine, recordIssue, recordOk } from "./lib.mjs";

export function syncEventIndex(opts, timeoutMs = 180_000) {
  return new Promise((resolvePromise) => {
    const child = spawn("node", ["scripts/sync-event-index.mjs"], {
      cwd: DAPP_ROOT,
      env: {
        ...process.env,
        INDEX_API_BASE: opts.base,
        CHAIN_ID: "31611",
        MEZO_RPC_URL: opts.rpc,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (d) => {
      out += d.toString();
    });
    child.stderr.on("data", (d) => {
      out += d.toString();
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        recordOk("index", "Event index catch-up completed");
      } else {
        recordIssue({
          kind: "index",
          message: `Event index sync exited ${code}`,
          tail: out.slice(-800),
        });
      }
      resolvePromise({ code, out });
    });
  });
}

export function indexScriptPath() {
  return resolve(DAPP_ROOT, "scripts/sync-event-index.mjs");
}

export { logLine };
