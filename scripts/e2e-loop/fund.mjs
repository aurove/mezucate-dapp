import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  parseEther,
  getAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  ADDR,
  DAPP_ROOT,
  REPO_ROOT,
  logLine,
  recordIssue,
  recordOk,
  rpc,
} from "./lib.mjs";
import { FUNDER, uniqueWallets } from "./wallets.mjs";

const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function transfer(address,uint256) returns (bool)",
  "function mint(address,uint256) returns (bool)",
  "function allowance(address,address) view returns (uint256)",
]);

const ledgerAbi = parseAbi([
  "function depositErc20(uint8 variant, uint256 epochs, uint256 amount, address to) returns (uint256 trancheId, uint256 sharesOut)",
  "function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes data)",
  "function setApprovalForAll(address operator, bool approved)",
  "function balanceOf(address account, uint256 id) view returns (uint256)",
]);

const chain = {
  id: 31611,
  name: "Mezo Testnet",
  nativeCurrency: { name: "BTC", symbol: "BTC", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
};

function shimBytecode(kind) {
  const file =
    kind === "btc"
      ? "LocalBtcShim.json"
      : kind === "mezo"
        ? "LocalMezoShim.json"
        : "LocalMusdShim.json";
  const path = resolve(REPO_ROOT, "packages/core/out/Erc20Shim.sol", file);
  const artifact = JSON.parse(readFileSync(path, "utf8"));
  const bytecode = artifact?.deployedBytecode?.object;
  if (!bytecode?.startsWith("0x")) {
    throw new Error(`Missing shim bytecode at ${path}`);
  }
  return bytecode;
}

async function tokenBalanceWorks(rpcUrl, token, holder) {
  try {
    await rpc(rpcUrl, "eth_call", [
      {
        to: token,
        data: `0x70a08231${holder.slice(2).toLowerCase().padStart(64, "0")}`,
      },
      "latest",
    ]);
    return true;
  } catch {
    return false;
  }
}

async function liveBalance(liveRpc, token, holder) {
  try {
    const raw = await rpc(liveRpc, "eth_call", [
      {
        to: token,
        data: `0x70a08231${holder.slice(2).toLowerCase().padStart(64, "0")}`,
      },
      "latest",
    ]);
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

const PROTOCOL_HOLDERS = [
  ADDR.ledger,
  ADDR.vault,
  ADDR.avBTCmManager,
  ADDR.avMEZOmManager,
  ADDR.avBTCmSink,
  ADDR.avMEZOmSink,
  ADDR.avBTCm,
  ADDR.avMEZOm,
  ADDR.avBTCmGauge,
  ADDR.avMEZOmGauge,
  ADDR.npm,
  ADDR.swapRouter,
  ADDR.zap,
  ADDR.poolMusdAvBtcm,
  ADDR.poolAvBtcmAvMezom,
  ADDR.poolBtcMezo,
  ADDR.poolBtcMusd,
  ADDR.veBtc,
  ADDR.veMezo,
  ADDR.factory,
];

async function mint(walletClient, publicClient, token, to, amount) {
  if (amount <= 0n) return;
  const hash = await walletClient.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: "mint",
    args: [to, amount],
  });
  await publicClient.waitForTransactionReceipt({ hash });
}

async function ensureShim(opts, kind, token) {
  const holder = FUNDER.address;
  const works = await tokenBalanceWorks(opts.rpc, token, holder);
  if (works) {
    logLine("FUND", `${kind} balanceOf already works`);
    return false;
  }
  const code = shimBytecode(kind);
  await rpc(opts.rpc, "anvil_setCode", [token, code]);
  logLine("FUND", `installed ${kind} shim at ${token}`);
  return true;
}

async function restoreAndMint(opts, publicClient, funderClient, token, kind) {
  const installed = await ensureShim(opts, kind, token);
  if (installed) {
    for (const holder of PROTOCOL_HOLDERS) {
      const bal = await liveBalance(opts.liveRpc, token, holder);
      if (bal > 0n) {
        await mint(funderClient, publicClient, token, getAddress(holder), bal);
      }
    }
  }
  const target = kind === "btc" ? parseEther("40") : parseEther("8000");
  for (const wallet of uniqueWallets()) {
    const current = await publicClient.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [wallet.address],
    });
    if (current < target) {
      await mint(funderClient, publicClient, token, wallet.address, target - current);
    }
  }
}

async function fundMusd(publicClient, funderClient) {
  const target = parseEther("40");
  const funderBal = await publicClient.readContract({
    address: ADDR.musd,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [FUNDER.address],
  });
  for (const wallet of uniqueWallets()) {
    if (wallet.address.toLowerCase() === FUNDER.address.toLowerCase()) continue;
    const current = await publicClient.readContract({
      address: ADDR.musd,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [wallet.address],
    });
    if (current >= target) continue;
    const need = target - current;
    const available = await publicClient.readContract({
      address: ADDR.musd,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [FUNDER.address],
    });
    if (available < need) {
      recordIssue({
        kind: "fund",
        message: `Funder MUSD too low to top up ${wallet.label}`,
        available: available.toString(),
        need: need.toString(),
      });
      continue;
    }
    const hash = await funderClient.writeContract({
      address: ADDR.musd,
      abi: erc20Abi,
      functionName: "transfer",
      args: [wallet.address, need],
    });
    await publicClient.waitForTransactionReceipt({ hash });
  }
  logLine("FUND", "MUSD top-up complete", { funderStart: funderBal.toString() });
}

async function wrapMarket(opts, publicClient, wallet, market) {
  const account = privateKeyToAccount(wallet.privateKey);
  const client = createWalletClient({
    account,
    chain: { ...chain, rpcUrls: { default: { http: [opts.rpc] } } },
    transport: http(opts.rpc),
  });
  const id20 = market === "avBTCm" ? ADDR.avBTCm : ADDR.avMEZOm;
  const underlying = market === "avBTCm" ? ADDR.btc : ADDR.mezo;
  const variant = market === "avBTCm" ? 1 : 2;
  const epochs = market === "avBTCm" ? 4n : 208n;
  const trancheId = market === "avBTCm" ? 65540n : 131280n;
  const amount = market === "avBTCm" ? parseEther("8") : parseEther("2000");

  const id20Bal = await publicClient.readContract({
    address: id20,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [wallet.address],
  });
  if (id20Bal >= amount) return;

  const need = amount - id20Bal;
  const allowance = await publicClient.readContract({
    address: underlying,
    abi: erc20Abi,
    functionName: "allowance",
    args: [wallet.address, ADDR.ledger],
  });
  if (allowance < need) {
    const hash = await client.writeContract({
      address: underlying,
      abi: erc20Abi,
      functionName: "approve",
      args: [ADDR.ledger, need],
    });
    await publicClient.waitForTransactionReceipt({ hash });
  }
  const depositHash = await client.writeContract({
    address: ADDR.ledger,
    abi: ledgerAbi,
    functionName: "depositErc20",
    args: [variant, epochs, need, wallet.address],
  });
  await publicClient.waitForTransactionReceipt({ hash: depositHash });
  const wrapHash = await client.writeContract({
    address: ADDR.ledger,
    abi: ledgerAbi,
    functionName: "safeTransferFrom",
    args: [wallet.address, id20, trancheId, need, "0x"],
  });
  await publicClient.waitForTransactionReceipt({ hash: wrapHash });
}

export async function fundAll(opts) {
  const transport = http(opts.rpc);
  const publicClient = createPublicClient({
    chain: { ...chain, rpcUrls: { default: { http: [opts.rpc] } } },
    transport,
  });
  const funderAccount = privateKeyToAccount(FUNDER.privateKey);
  const funderClient = createWalletClient({
    account: funderAccount,
    chain: { ...chain, rpcUrls: { default: { http: [opts.rpc] } } },
    transport,
  });

  for (const wallet of uniqueWallets()) {
    await rpc(opts.rpc, "anvil_setBalance", [
      wallet.address,
      `0x${parseEther("100").toString(16)}`,
    ]);
  }
  recordOk("fund", "Gave roster wallets 100 BTC gas");

  await restoreAndMint(opts, publicClient, funderClient, ADDR.btc, "btc");
  await restoreAndMint(opts, publicClient, funderClient, ADDR.mezo, "mezo");
  recordOk("fund", "BTC/MEZO shims and balances ready");

  try {
    await fundMusd(publicClient, funderClient);
    recordOk("fund", "MUSD balances ready");
  } catch (error) {
    recordIssue({
      kind: "fund",
      message: `MUSD funding failed: ${error.message}`,
    });
  }

  for (const wallet of uniqueWallets()) {
    for (const market of ["avBTCm", "avMEZOm"]) {
      try {
        await wrapMarket(opts, publicClient, wallet, market);
        recordOk("fund", `Wrapped ${market} for ${wallet.label}`, {
          address: wallet.address,
        });
      } catch (error) {
        recordIssue({
          kind: "fund",
          message: `Wrap ${market} failed for ${wallet.label}: ${error.message}`,
          address: wallet.address,
        });
      }
    }
  }
}

export function dappRoot() {
  return DAPP_ROOT;
}
