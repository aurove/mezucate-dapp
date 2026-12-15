"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { decodeEventLog, type Address, type Log } from "viem";
import { useAccount, useChainId, useWalletClient } from "wagmi";
import { getContractAbi, getContractAddress } from "@/contracts";
import { writeCampaignLocalMeta } from "@/lib/campaigns";
import { notify } from "@/lib/notifications";
import { getExplorerAddressUrl, shortHash } from "@/lib/notifications/urls";
import { getId20Markets, type Id20Market } from "@/lib/markets/id20";
import { saveCampaignMeta } from "@/lib/storage/client";
import {
  TransactionFlowButton,
  makeContractWriteStep,
  type TxStepResult,
} from "@/lib/tx-flow";
import { shortAddress } from "@/lib/web3/format";
import { getAppChain } from "@/lib/web3/chains";

const MAX_RECIPIENTS_CAP = 64;

function parseCampaignCreated(
  logs: Log[],
  chainId: number,
): Address | null {
  const abi = getContractAbi(chainId, "CampaignFactory");
  if (!abi) return null;

  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName !== "CampaignCreated") continue;
      const args = decoded.args as { campaign?: Address };
      if (args.campaign) return args.campaign;
    } catch {
      continue;
    }
  }
  return null;
}

export function NewCampaignForm() {
  const router = useRouter();
  const { address } = useAccount();
  const chainId = useChainId();
  const { data: walletClient } = useWalletClient();
  const appChain = getAppChain();
  const markets = useMemo(() => getId20Markets(), []);

  const [name, setName] = useState("Matsnet Builders Week");
  const [description, setDescription] = useState(
    "Reward quality builders shipping on Mezo this week.",
  );
  const [maxRecipients, setMaxRecipients] = useState("8");
  const [marketKey, setMarketKey] = useState<Id20Market["key"]>(markets[0].key);
  const [createdAddress, setCreatedAddress] = useState<Address | null>(null);

  const market = markets.find((m) => m.key === marketKey) ?? markets[0];
  const factoryAddress = getContractAddress(appChain.id, "CampaignFactory");

  const maxRecipientsNum = Number.parseInt(maxRecipients, 10);
  const maxRecipientsValid =
    Number.isInteger(maxRecipientsNum) &&
    maxRecipientsNum >= 1 &&
    maxRecipientsNum <= MAX_RECIPIENTS_CAP;

  const formValid = Boolean(name.trim()) && maxRecipientsValid && Boolean(factoryAddress);

  const steps = useMemo(
    () => [
      makeContractWriteStep({
        key: "create-campaign",
        label: "Deploy campaign",
        displayLabelBtn: true,
        contractName: "CampaignFactory",
        variables: {
          functionName: "create",
          args: [market.id20, market.gauge, BigInt(maxRecipientsNum || 1)],
        },
      }),
    ],
    [market.gauge, market.id20, maxRecipientsNum],
  );

  const onComplete = (results: TxStepResult[]) => {
    void (async () => {
      const create = results.find(
        (r) => r.key === "create-campaign" && !r.skipped,
      );
      const campaign = create?.receipt
        ? parseCampaignCreated(create.receipt.logs as Log[], chainId)
        : null;

      if (campaign) {
        setCreatedAddress(campaign);
        const explorer = getExplorerAddressUrl(chainId, campaign);
        notify.success("Campaign deployed", shortAddress(campaign));
        notify.push({
          type: "success",
          title: "Campaign ready",
          message: `${name.trim()} is live at ${shortAddress(campaign)}.`,
          action: explorer
            ? { label: "View on explorer", href: explorer, external: true }
            : { label: "Back to campaigns", href: "/app/campaigns" },
          dismissAfterMs: 12_000,
        });

        // Always keep a local cache; persist to Postgres when DATABASE_URL is set.
        writeCampaignLocalMeta(campaign, {
          name: name.trim(),
          description: description.trim(),
          market: market.key,
          createdAt: Date.now(),
          txHash: create?.hash ?? null,
        });

        if (walletClient && address) {
          try {
            await saveCampaignMeta({
              walletClient,
              account: address,
              chainId,
              campaign,
              name: name.trim(),
              description: description.trim(),
              marketKey: market.key,
            });
          } catch (error) {
            notify.info(
              "Metadata saved locally",
              error instanceof Error
                ? error.message
                : "Could not reach campaign storage API",
            );
          }
        }

        window.setTimeout(() => {
          router.push("/app/campaigns");
        }, 1200);
        return;
      }

      notify.success(
        "Campaign transaction confirmed",
        create?.hash ? `Tx ${shortHash(create.hash)}` : undefined,
      );
    })();
  };

  return (
    <div className="flex min-h-[min(70vh,40rem)] flex-col gap-5">
      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest">
          Launch a campaign
        </h2>
        <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute">
          Create a Campaign clone for a Mezo dApp. Fund it with yield from
          Aurove liquid locked Earn positions. Set a recipient cap (1–
          {MAX_RECIPIENTS_CAP}).
        </p>
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex flex-col gap-2">
            <span className="mono-label text-tan">Campaign name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="mono-label text-tan">
              Max recipients (per allocation)
            </span>
            <input
              inputMode="numeric"
              value={maxRecipients}
              onChange={(e) => setMaxRecipients(e.target.value)}
              className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30"
            />
          </label>
          <label className="flex flex-col gap-2 md:col-span-2">
            <span className="mono-label text-tan">Description</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="min-h-[110px] px-3.5 py-3 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30 resize-y"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="mono-label text-tan">Id20 / Earn market</span>
            <select
              value={marketKey}
              onChange={(e) =>
                setMarketKey(e.target.value as Id20Market["key"])
              }
              className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30"
            >
              {markets.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-2">
            <span className="mono-label text-tan">Creator wallet</span>
            <input
              readOnly
              disabled
              value={address ? address : "Connect wallet to set creator"}
              className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream/70 font-mono text-xs text-mute"
            />
          </label>
        </div>

        <p className="m-0 mt-5 rounded-xl bg-sage/20 px-3.5 py-3 text-sm text-forest-deep">
          You remain the creator (only you can{" "}
          <span className="font-mono">allocateRewards</span>). Sponsors can
          deposit principal later. Deploy uses{" "}
          <span className="font-mono">CampaignFactory.create</span>
          {factoryAddress ? (
            <>
              {" "}
              at{" "}
              <span className="font-mono">{shortAddress(factoryAddress)}</span> on{" "}
              {appChain.name}.
            </>
          ) : (
            <>
              {" "}
              — contracts are not deployed on {appChain.name} ({appChain.id}).
              Deploy stays disabled until a registry entry exists for this
              network.
            </>
          )}
        </p>

        {!factoryAddress ? (
          <p className="m-0 mt-3 text-xs font-semibold text-tan">
            Contracts not deployed on this network.
          </p>
        ) : null}

        {!maxRecipientsValid ? (
          <p className="m-0 mt-3 text-xs font-semibold text-sage-deep">
            Max recipients must be an integer from 1 to {MAX_RECIPIENTS_CAP}{" "}
            (limits one allocateRewards ballot, not a weekly on-chain cap).
          </p>
        ) : null}

        {createdAddress ? (
          <p className="m-0 mt-3 text-sm font-semibold text-forest">
            Deployed · {shortAddress(createdAddress)}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2.5">
          <TransactionFlowButton
            steps={steps}
            disabled={!formValid}
            onComplete={onComplete}
          >
            Deploy campaign
          </TransactionFlowButton>
          <Link
            href="/app/campaigns"
            className="inline-flex items-center justify-center min-h-11 px-5 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest hover:border-forest/30"
          >
            Cancel
          </Link>
        </div>
      </section>
    </div>
  );
}
