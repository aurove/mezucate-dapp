"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Address, Log } from "viem";
import { useAccount, useChainId, useWalletClient } from "wagmi";
import { getContractAddress } from "@/contracts";
import {
  factoryCreateTakesMaxRecipients,
  parseCampaignCreated,
  writeCampaignLocalMeta,
  type CampaignDetail,
} from "@/lib/campaigns";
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
};

export function MigrateLegacyCampaignPanel({
  detail,
  name,
  description,
  marketKey,
}: Props) {
  const router = useRouter();
  const { address } = useAccount();
  const chainId = useChainId();
  const { data: walletClient } = useWalletClient();
  const gmailLink = useGmailWalletLink();
  const appChain = getAppChain();
  const [migratedAddress, setMigratedAddress] = useState<Address | null>(null);

  const factoryAddress = getContractAddress(appChain.id, "CampaignFactory");
  const merkleFactoryReady =
    Boolean(factoryAddress) && !factoryCreateTakesMaxRecipients(appChain.id);
  const isCreator = addressesMatch(address, detail.creator);
  const metaName = name.trim() || `Campaign ${shortAddress(detail.address)}`;
  const metaDescription = description.trim();
  const metaMarket = marketKey ?? detail.marketKey;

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

      setMigratedAddress(campaign);
      const explorer = getExplorerAddressUrl(chainId, campaign);
      notify.success("New campaign deployed", shortAddress(campaign));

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

      if (walletClient && address) {
        try {
          await saveCampaignMeta({
            walletClient,
            account: address,
            chainId,
            campaign,
            name: metaName,
            description: metaDescription,
            marketKey: metaMarket,
          });
          notify.success(
            "Metadata migrated",
            `${metaName} now points at ${shortAddress(campaign)}.`,
          );
        } catch (error) {
          notify.info(
            "Metadata saved locally",
            error instanceof Error
              ? error.message
              : "Could not reach campaign storage API",
          );
        }
      }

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
    })();
  };

  return (
    <section className="rounded-2xl border border-tan/40 bg-white p-5 sm:p-6">
      <p className="m-0 mono-label text-tan">Legacy campaign</p>
      <h3 className="m-0 mt-2 text-xl font-bold tracking-tight text-forest">
        Deploy a Merkle campaign
      </h3>
      <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute">
        This campaign still uses ballot rewards. Deploy a new campaign on the
        current factory for the same Id20 market, then copy this campaign&apos;s
        name, description, and market onto it. Principal and leftover claims stay
        on this address.
      </p>

      {!merkleFactoryReady ? (
        <p className="m-0 mt-3 text-xs font-semibold text-tan">
          The Merkle CampaignFactory is not available on {appChain.name}.
        </p>
      ) : null}

      {address && !isCreator ? (
        <p className="m-0 mt-3 text-xs font-semibold text-tan">
          Only the campaign owner {shortAddress(detail.creator)} can deploy the
          replacement and migrate metadata.
        </p>
      ) : null}

      {address && isCreator && !gmailLink.loading && !gmailLink.linked ? (
        <div className="mt-4">
          <GmailLinkNotice message={gmailLink.message} />
        </div>
      ) : null}

      {migratedAddress ? (
        <p className="m-0 mt-3 text-sm font-semibold text-forest">
          Deployed · {shortAddress(migratedAddress)}
        </p>
      ) : null}

      <div className="mt-5">
        <TransactionFlowButton
          steps={steps}
          disabled={
            !merkleFactoryReady ||
            Boolean(address && !isCreator) ||
            !gmailLink.linked
          }
          onComplete={onComplete}
        >
          Deploy new campaign
        </TransactionFlowButton>
      </div>
    </section>
  );
}
