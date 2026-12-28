import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const __dirname = dirname(fileURLToPath(import.meta.url));
export const DAPP_ROOT = resolve(__dirname, "../..");
export const REPO_ROOT = resolve(DAPP_ROOT, "../..");
export const STATE_DIR = process.env.MZ_E2E_STATE_DIR?.trim() || "/tmp/mezucate-e2e-loop";

export const ADDR = {
  btc: "0x7b7C000000000000000000000000000000000000",
  mezo: "0x7B7c000000000000000000000000000000000001",
  musd: "0x118917a40FAF1CD7a13dB0Ef56C86De7973Ac503",
  avBTCm: "0xf2aeB53d71CD541EFeaA37788F0841D7d21612F9",
  avMEZOm: "0x0aeDdEaB271Bc032d6758c34Dc8356632D6F812e",
  avBTCmGauge: "0xA283116a40ea16389EDe116Ea6E7B45965eAd00B",
  avMEZOmGauge: "0xd7611077D3C6434a0C219bE60f2d922a949044c7",
  ledger: "0xE276fB7B0376aBbb1a11B14f31E3773C331aE7D7",
  vault: "0x134bEDB1aC051CD9DcdC2C340f86382Ca367976F",
  avBTCmManager: "0xb9d175Ec7b98A5E1D9671Ca09E20764A1cB143F6",
  avMEZOmManager: "0x1e1fabA47C07EB7Fa104B201435de6Fa64D6c7E7",
  avBTCmSink: "0xC3A9810447c143774b86f2CE4413E446e2E0dFB0",
  avMEZOmSink: "0xA17e19dFf6Aa31d31D6456ECc11F73eb5a9EFB37",
  factory: "0x086ce0Da44C88Dac96cF0Dc4c5b2237eACca2E71",
  swapRouter: "0x3112908bB72ce9c26a321Eeb22EC8e051F3b6E6a",
  npm: "0x9b753e11bfed0d88f6e1d2777e3c7dac42f96062",
  zap: "0x174C2C74cC3C1a4a4b8d1d62c2597D8E7467aC7B",
  poolMusdAvBtcm: "0x0Ed7a98157Dd7DDAB6eA51D477eA933AA911b850",
  poolAvBtcmAvMezom: "0x81a369A10217b760e8499a0Eb2de930Df10eBE4d",
  poolBtcMezo: "0xe110e727DDa9fC28222Ed83aF176536a9ead6cE3",
  poolBtcMusd: "0x0f5557d9f2bE5728779bB7d885DE00f5384470Fc",
  veBtc: "0x38E35d92E6Bfc6787272A62345856B13eA12130a",
  veMezo: "0xaCE816CA2bcc9b12C59799dcC5A959Fb9b98111b",
};

export const WEEK = 7 * 24 * 60 * 60;
export const ANVIL_MNEMONIC =
  "test test test test test test test test test test test junk";

export function ensureStateDir() {
  mkdirSync(STATE_DIR, { recursive: true });
  mkdirSync(resolve(STATE_DIR, "shots"), { recursive: true });
}

export function statePath(name) {
  return resolve(STATE_DIR, name);
}

export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2));
}

export function nowIso() {
  return new Date().toISOString();
}

export function logLine(kind, message, extra) {
  const line = extra
    ? `${nowIso()} [${kind}] ${message} ${JSON.stringify(extra)}`
    : `${nowIso()} [${kind}] ${message}`;
  console.log(line);
  appendFileSync(statePath("run.log"), `${line}\n`);
}

export function recordIssue(issue) {
  const row = { t: nowIso(), ...issue };
  appendFileSync(statePath("issues.jsonl"), `${JSON.stringify(row)}\n`);
  logLine("ISSUE", issue.message || issue.kind || "issue", row);
  return row;
}

export function recordOk(kind, message, extra) {
  const row = { t: nowIso(), kind, message, ...extra };
  appendFileSync(statePath("ok.jsonl"), `${JSON.stringify(row)}\n`);
  logLine("OK", message, extra);
}

export function shouldStop() {
  return existsSync(statePath("STOP"));
}

export async function rpc(rpcUrl, method, params = []) {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) {
    throw new Error(`${method}: ${json.error.message || JSON.stringify(json.error)}`);
  }
  return json.result;
}

export async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

export function parseArgs(argv) {
  const out = {
    base: process.env.MZ_E2E_BASE?.trim() || "http://127.0.0.1:3002",
    rpc: process.env.MZ_E2E_RPC?.trim() || "http://127.0.0.1:8545",
    liveRpc: process.env.MZ_E2E_LIVE_RPC?.trim() || "https://rpc.test.mezo.org",
    headed: false,
    rounds: 0,
    skipUi: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base") out.base = argv[++i];
    else if (arg === "--rpc") out.rpc = argv[++i];
    else if (arg === "--headed") out.headed = true;
    else if (arg === "--rounds") out.rounds = Number(argv[++i] || 0);
    else if (arg === "--skip-ui") out.skipUi = true;
    else if (arg === "--help") out.help = true;
  }
  return out;
}
