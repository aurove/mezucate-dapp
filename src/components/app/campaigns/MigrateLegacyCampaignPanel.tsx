"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Address, Log } from "viem";
import { useAccount, useChainId, usePublicClient, useWalletClient } from "wagmi";
import { getContractAddress } from "@/contracts";
import {
  factoryCreateTakesMaxRecipients,
  parseCampaignCreated,
  writeCampaignLocalMeta,
  type CampaignDetail,
} from "@/lib/campaigns";
import {
  defaultMigrationNotice,
  migrateLegacyCampaignFunds,
} from "@/lib/campaigns/migrateLegacyFunds";
import { getBlockTime, getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import { notify } from "@/lib/notifications";
import { getExplorerAddressUrl } from "@/lib/notifications/urls";
import { saveCampaignMeta } from "@/lib/storage/client";
import {
  TransactionFlowButton,
  makeContractWriteStep,
  type TxStepResult,
} from "@/lib/tx-flow";
import { getAppChain } from "@/lib/web3/chains";
import { addressesMatch, shortAddress } from "@/lib/web3/format";
import { GmailLinkNotice } from "@/components/app/ui/GmailLinkNotice";
import { useGmailWalletLink } from "@/lib/auth/use-gmail-link";

type Props = {
  detail: CampaignDetail;
  name: string;
  description: string;
  marketKey: string | null;
  migratedTo?: string | null;
};

export function MigrateLegacyCampaignPanel({
  detail,
  name,
  description,
  marketKey,
  migratedTo,
}: Props) {
  const router = useRouter();
  const { address } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const gmailLink = useGmailWalletLink();
  const appChain = getAppChain();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [successor, setSuccessor] = useState<Address | null>(
    migratedTo ? (migratedTo as Address) : null,
  );

  const factoryAddress = getContractAddress(appChain.id, "CampaignFactory");
  const merkleFactoryReady =
    Boolean(factoryAddress) && !factoryCreateTakesMaxRecipients(appChain.id);
  const isCreator = addressesMatch(address, detail.creator);
  const metaName = name.trim() || `Campaign ${shortAddress(detail.address)}`;
  const metaDescription = description.trim();
  const metaMarket = marketKey ?? detail.marketKey;
  const existingSuccessor = successor ?? (migratedTo as Address | null);

  const steps = useMemo(
    () => [
      makeContractWriteStep({
        key: "migrate-create-campaign",
        label: "Deploy new campaign",
        displayLabelBtn: true,
        contractName: "CampaignFactory",
        variables: {
          functionName: "create",
          args: [detail.id20, detail.gauge],
        },
      }),
    ],
    [detail.gauge, detail.id20],
  );

  const finishMigration = async (campaign: Address, create?: TxStepResult) => {
    if (!walletClient || !address || !publicClient) {
      throw new Error("Connect the campaign owner wallet to finish migration.");
    }

    setSuccessor(campaign);
    setStatus("Moving principal and surplus onto the new campaign…");
    const funds = await migrateLegacyCampaignFunds({
      walletClient,
      publicClient,
      chainId,
      account: address,
      legacyCampaign: detail.address,
      successor: campaign,
      id20: detail.id20,
      registry: detail.registry,
    });

    const notice = defaultMigrationNotice(campaign);
    let createdAt = 0;
    try {
      createdAt = create?.receipt
        ? (await getBlockTime(Number(create.receipt.blockNumber), chainId))
            .timestampMs
        : await getBlockchainTimeMs();
    } catch {
      // Keep going so metadata can still be copied.
    }

    writeCampaignLocalMeta(campaign, {
      name: metaName,
      description: metaDescription,
      market: metaMarket ?? "",
      createdAt,
      txHash: create?.hash ?? null,
    });

    setStatus("Copying metadata and writing the migration notice…");
    await saveCampaignMeta({
      walletClient,
      account: address,
      chainId,
      campaign,
      name: metaName,
      description: metaDescription,
      marketKey: metaMarket,
      migratedFrom: detail.address,
      migrationNotice: `This Merkle campaign continues ${shortAddress(detail.address)}.`,
    });
    await saveCampaignMeta({
      walletClient,
      account: address,
      chainId,
      campaign: detail.address,
      name: metaName,
      description: metaDescription,
      marketKey: metaMarket,
      migratedTo: campaign,
      migrationNotice: notice,
    });

    const moved = [
      funds.principalMoved > BigInt(0) ? "principal" : null,
      funds.yieldMoved > BigInt(0) ? "surplus" : null,
    ]
      .filter(Boolean)
      .join(" and ");
    notify.success(
      "Migration complete",
      moved
        ? `Moved ${moved} to ${shortAddress(campaign)}.`
        : `Metadata now points at ${shortAddress(campaign)}.`,
    );
    for (const note of funds.notes) {
      notify.info("Left on the old campaign", note);
    }

    const explorer = getExplorerAddressUrl(chainId, campaign);
    notify.push({
      type: "success",
      title: "Merkle campaign ready",
      message: `${metaName} is live at ${shortAddress(campaign)}.`,
      action: explorer
        ? { label: "View on explorer", href: explorer, external: true }
        : { label: "Open campaign", href: `/app/campaigns/${campaign}` },
      dismissAfterMs: 12_000,
    });

    window.setTimeout(() => {
      router.push(`/app/campaigns/${campaign}`);
    }, 1200);
  };

  const onComplete = (results: TxStepResult[]) => {
    void (async () => {
      const create = results.find(
        (result) => result.key === "migrate-create-campaign" && !result.skipped,
      );
      const campaign = create?.receipt
        ? parseCampaignCreated(create.receipt.logs as Log[], chainId)
        : null;

      if (!campaign) {
        notify.error(
          "Campaign deploy incomplete",
          "The factory transaction confirmed, but the new campaign address was missing.",
        );
        return;
      }

      notify.success("New campaign deployed", shortAddress(campaign));
      setBusy(true);
      try {
        await finishMigration(campaign, create);
      } catch (error) {
        setSuccessor(campaign);
        notify.error(
          "Migration incomplete",
          error instanceof Error
            ? error.message
            : "The new campaign is live, but funds or metadata still need attention.",
        );
      } finally {
        setBusy(false);
        setStatus(null);
      }
    })();
  };

  const finishExisting = () => {
    if (!existingSuccessor) return;
    void (async () => {
      setBusy(true);
      try {
        await finishMigration(existingSuccessor);
      } catch (error) {
        notify.error(
          "Migration incomplete",
          error instanceof Error
            ? error.message
            : "Could not finish moving funds or metadata.",
        );
      } finally {
        setBusy(false);
        setStatus(null);
      }
    })();
  };

  return (
    <section className="rounded-2xl border border-tan/40 bg-white p-5 sm:p-6">
      <p className="m-0 mono-label text-tan">Legacy campaign</p>
      <h3 className="m-0 mt-2 text-xl font-bold tracking-tight text-forest">
        Deploy a Merkle campaign
      </h3>
      <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute">
        This campaign still uses ballot rewards. Deploy a replacement on the
        current factory, move the principal and surplus this wallet can
        relocate, copy name, description, and market onto the new campaign, and
        point this campaign at the successor with a migration notice. Other
        sponsors&apos; principal and unpaid ballot claims stay on this address.
      </p>

      {!merkleFactoryReady ? (
        <p className="m-0 mt-3 text-xs font-semibold text-tan">
          The Merkle CampaignFactory is not available on {appChain.name}.
        </p>
      ) : null}

      {address && !isCreator ? (
        <p className="m-0 mt-3 text-xs font-semibold text-tan">
          Only the campaign owner {shortAddress(detail.creator)} can deploy the
          replacement, move funds, and migrate metadata.
        </p>
      ) : null}

      {address && isCreator && !gmailLink.loading && !gmailLink.linked ? (
        <div className="mt-4">
          <GmailLinkNotice message={gmailLink.message} />
        </div>
      ) : null}

      {existingSuccessor ? (
        <p className="m-0 mt-3 text-sm font-semibold text-forest">
          Successor ·{" "}
          <Link
            href={`/app/campaigns/${existingSuccessor}`}
            className="underline"
          >
            {shortAddress(existingSuccessor)}
          </Link>
        </p>
      ) : null}

      {status ? (
        <p className="m-0 mt-3 text-sm text-mute">{status}</p>
      ) : null}

      <div className="mt-5">
        {existingSuccessor ? (
          <button
            type="button"
            onClick={finishExisting}
            disabled={
              busy ||
              !merkleFactoryReady ||
              Boolean(address && !isCreator) ||
              !walletClient ||
              !gmailLink.linked
            }
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-forest px-5 text-sm font-semibold text-cream disabled:opacity-50"
          >
            {busy ? "Finishing migration…" : "Finish moving funds and metadata"}
          </button>
        ) : (
          <TransactionFlowButton
            steps={steps}
            disabled={
              busy ||
              !merkleFactoryReady ||
              Boolean(address && !isCreator) ||
              !gmailLink.linked
            }
            onComplete={onComplete}
          >
            Deploy and migrate
          </TransactionFlowButton>
        )}
      </div>
    </section>
  );
}
