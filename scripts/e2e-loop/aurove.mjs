import { spawn } from "node:child_process";
import {
  createPublicClient,
  createWalletClient,
  encodePacked,
  http,
  parseAbi,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  ADDR,
  REPO_ROOT,
  WEEK,
  logLine,
  recordIssue,
  recordOk,
  rpc,
} from "./lib.mjs";
import { FUNDER } from "./wallets.mjs";

const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function allowance(address,address) view returns (uint256)",
]);

const routerAbi = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, int24 tickSpacing, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96)) payable returns (uint256 amountOut)",
]);

const poolAbi = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, bool unlocked)",
  "function liquidity() view returns (uint128)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function tickSpacing() view returns (int24)",
]);

const npmAbi = parseAbi([
  "function mint((address token0, address token1, int24 tickSpacing, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline, uint160 sqrtPriceX96)) payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
]);

const campaignAbi = parseAbi([
  "function claimGaugeRewards() returns (uint256)",
  "function unallocatedYield() view returns (uint256)",
  "function totalPrincipal() view returns (uint256)",
  "function accruedYield() view returns (uint256)",
]);

function clients(opts) {
  const chain = {
    id: 31611,
    name: "Mezo Testnet",
    nativeCurrency: { name: "BTC", symbol: "BTC", decimals: 18 },
    rpcUrls: { default: { http: [opts.rpc] } },
  };
  const transport = http(opts.rpc);
  const publicClient = createPublicClient({ chain, transport });
  const account = privateKeyToAccount(FUNDER.privateKey);
  const walletClient = createWalletClient({ account, chain, transport });
  return { publicClient, walletClient, account };
}

export async function chainSnapshot(opts) {
  const blockHex = await rpc(opts.rpc, "eth_blockNumber");
  const block = await rpc(opts.rpc, "eth_getBlockByNumber", ["latest", false]);
  return {
    block: Number.parseInt(blockHex, 16),
    timestamp: Number.parseInt(block.timestamp, 16),
  };
}

export async function advanceChain(opts, seconds, blocks = 2) {
  const before = await chainSnapshot(opts);
  if (seconds > 0) {
    await rpc(opts.rpc, "evm_increaseTime", [seconds]);
  }
  for (let i = 0; i < Math.max(1, blocks); i += 1) {
    await rpc(opts.rpc, "evm_mine");
  }
  const after = await chainSnapshot(opts);
  recordOk("time", `Advanced chain by ${seconds}s and ${blocks} blocks`, {
    before,
    after,
  });
  return after;
}

export async function advanceWeek(opts) {
  return advanceChain(opts, WEEK + 60, 3);
}

async function approveIfNeeded(publicClient, walletClient, token, owner, spender, amount) {
  const allowance = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, spender],
  });
  if (allowance >= amount) return;
  const hash = await walletClient.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: "approve",
    args: [spender, amount],
  });
  await publicClient.waitForTransactionReceipt({ hash });
}

async function swapExact(opts, tokenIn, tokenOut, amountIn, label) {
  const { publicClient, walletClient, account } = clients(opts);
  const bal = await publicClient.readContract({
    address: tokenIn,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [account.address],
  });
  if (bal < amountIn) {
    recordIssue({
      kind: "swap",
      message: `${label} skipped: funder balance too low`,
      bal: bal.toString(),
    });
    return false;
  }
  await approveIfNeeded(
    publicClient,
    walletClient,
    tokenIn,
    account.address,
    ADDR.swapRouter,
    amountIn,
  );
  const latest = await publicClient.getBlock();
  const deadline = latest.timestamp + 1200n;
  const hash = await walletClient.writeContract({
    address: ADDR.swapRouter,
    abi: routerAbi,
    functionName: "exactInputSingle",
    args: [
      {
        tokenIn,
        tokenOut,
        tickSpacing: 200,
        recipient: account.address,
        deadline,
        amountIn,
        amountOutMinimum: 0n,
        sqrtPriceLimitX96: 0n,
      },
    ],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    recordIssue({ kind: "swap", message: `${label} reverted`, hash });
    return false;
  }
  recordOk("swap", label, { hash });
  return true;
}

async function addLiquidity(opts, pool, amountsByToken, label) {
  const { publicClient, walletClient, account } = clients(opts);
  const [token0, token1, tickSpacing, slot0, liquidity] = await Promise.all([
    publicClient.readContract({ address: pool, abi: poolAbi, functionName: "token0" }),
    publicClient.readContract({ address: pool, abi: poolAbi, functionName: "token1" }),
    publicClient.readContract({ address: pool, abi: poolAbi, functionName: "tickSpacing" }),
    publicClient.readContract({ address: pool, abi: poolAbi, functionName: "slot0" }),
    publicClient.readContract({ address: pool, abi: poolAbi, functionName: "liquidity" }),
  ]);
  const amount0 = amountsByToken[token0.toLowerCase()] ?? 0n;
  const amount1 = amountsByToken[token1.toLowerCase()] ?? 0n;
  if (amount0 === 0n && amount1 === 0n) {
    throw new Error(`${label} missing token amounts for ${token0}/${token1}`);
  }
  if (liquidity === 0n) {
    recordIssue({ kind: "liquidity", message: `${label} pool has zero active liquidity` });
  }
  const tick = Number(slot0[1]);
  const spacing = Number(tickSpacing);
  const tickLower = Math.floor(tick / spacing) * spacing - spacing * 20;
  const tickUpper = Math.floor(tick / spacing) * spacing + spacing * 20;
  await approveIfNeeded(publicClient, walletClient, token0, account.address, ADDR.npm, amount0);
  await approveIfNeeded(publicClient, walletClient, token1, account.address, ADDR.npm, amount1);
  const latest = await publicClient.getBlock();
  const deadline = latest.timestamp + 1200n;
  const hash = await walletClient.writeContract({
    address: ADDR.npm,
    abi: npmAbi,
    functionName: "mint",
    args: [
      {
        token0,
        token1,
        tickSpacing,
        tickLower,
        tickUpper,
        amount0Desired: amount0,
        amount1Desired: amount1,
        amount0Min: 0n,
        amount1Min: 0n,
        recipient: account.address,
        deadline,
        sqrtPriceX96: 0n,
      },
    ],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    recordIssue({ kind: "liquidity", message: `${label} mint reverted`, hash });
    return false;
  }
  recordOk("liquidity", `${label} minted`, { hash, tick, tickLower, tickUpper });
  return true;
}

function runOps(args, timeoutMs = 900_000) {
  return new Promise((resolve) => {
    const child = spawn(
      "pnpm",
      ["ops", ...args],
      {
        cwd: REPO_ROOT,
        env: { ...process.env, TS_NODE_TRANSPILE_ONLY: "1" },
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      },
    );
    let out = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        child.kill("SIGTERM");
      }
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      out += d.toString();
    });
    child.stderr.on("data", (d) => {
      out += d.toString();
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        code: timedOut ? 124 : code,
        out: `${timedOut ? "claim-rebases timed out\n" : ""}${out.slice(-4000)}`,
      });
    });
  });
}

export async function harvestYield(opts) {
  const result = await runOps([
    "manage",
    "claim-rebases",
    "testnet",
    "--rpc-url",
    opts.rpc,
    "--exec",
  ]);
  if (result.code === 0) {
    recordOk("yield", "claim-rebases testnet completed");
  } else {
    recordIssue({
      kind: "yield",
      message: `claim-rebases exited ${result.code}`,
      tail: result.out.slice(-800),
    });
    // The full run stops at an earlier phase; still move sink rewards into gauges.
    await harvestId20(opts);
  }
  return result;
}

export async function harvestId20(opts) {
  const result = await runOps([
    "manage",
    "claim-rebases",
    "testnet",
    "--rpc-url",
    opts.rpc,
    "--id20-only",
    "--exec",
  ]);
  if (result.code === 0) {
    const harvested = result.out
      .split("\n")
      .filter((line) => line.includes("[id20]") && /harvested|skipped/.test(line))
      .map((line) => line.slice(line.indexOf("[id20]")));
    recordOk("yield", "claim-rebases Id20 harvest completed", { harvested });
  } else {
    recordIssue({
      kind: "yield",
      message: `claim-rebases Id20 harvest exited ${result.code}`,
      tail: result.out.slice(-800),
    });
  }
  return result;
}

export async function pullCampaignGauges(opts, campaigns) {
  const { publicClient, walletClient } = clients(opts);
  for (const campaign of campaigns) {
    try {
      const hash = await walletClient.writeContract({
        address: campaign,
        abi: campaignAbi,
        functionName: "claimGaugeRewards",
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") {
        recordIssue({
          kind: "yield",
          message: `claimGaugeRewards reverted for ${campaign}`,
          hash,
        });
      } else {
        recordOk("yield", `Pulled gauge rewards for ${campaign}`, { hash });
      }
    } catch (error) {
      const msg = error.shortMessage || error.message;
      if (/NoGaugeRewards|no gauge|0xf7802d23/i.test(msg)) {
        recordIssue({
          kind: "yield",
          message: `NoGaugeRewards for ${campaign}`,
        });
      } else {
        recordIssue({
          kind: "yield",
          message: `claimGaugeRewards failed for ${campaign}: ${msg}`,
        });
      }
    }
  }
}

export async function runAuroveTick(opts, round) {
  const snap = await chainSnapshot(opts);
  logLine("AUROVE", `tick round=${round}`, snap);

  const hops = [
    [ADDR.musd, ADDR.avBTCm, parseEther("1"), "MUSD→avBTCm"],
    [ADDR.avBTCm, ADDR.musd, parseEther("0.01"), "avBTCm→MUSD"],
    [ADDR.avBTCm, ADDR.avMEZOm, parseEther("0.01"), "avBTCm→avMEZOm"],
    [ADDR.avMEZOm, ADDR.avBTCm, parseEther("1"), "avMEZOm→avBTCm"],
  ];
  const hop = hops[round % hops.length];
  try {
    await swapExact(opts, hop[0], hop[1], hop[2], hop[3]);
  } catch (error) {
    recordIssue({
      kind: "swap",
      message: `${hop[3]} failed: ${error.shortMessage || error.message}`,
    });
  }

  if (round % 2 === 0) {
    try {
      await addLiquidity(
        opts,
        ADDR.poolMusdAvBtcm,
        {
          [ADDR.musd.toLowerCase()]: parseEther("2"),
          [ADDR.avBTCm.toLowerCase()]: parseEther("0.02"),
        },
        "MUSD-avBTCm",
      );
    } catch (error) {
      recordIssue({
        kind: "liquidity",
        message: `MUSD-avBTCm add failed: ${error.shortMessage || error.message}`,
      });
    }
  } else {
    try {
      await addLiquidity(
        opts,
        ADDR.poolAvBtcmAvMezom,
        {
          [ADDR.avBTCm.toLowerCase()]: parseEther("0.02"),
          [ADDR.avMEZOm.toLowerCase()]: parseEther("2"),
        },
        "avBTCm-avMEZOm",
      );
    } catch (error) {
      recordIssue({
        kind: "liquidity",
        message: `avBTCm-avMEZOm add failed: ${error.shortMessage || error.message}`,
      });
    }
  }

  if (round % 3 === 0) {
    await harvestYield(opts);
  }

  await advanceChain(opts, 15 * 60, 2);
}

export { encodePacked };
