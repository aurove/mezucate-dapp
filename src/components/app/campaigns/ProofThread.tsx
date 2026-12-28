"use client";

import { useBlockchainTimeMs } from "@/lib/web3/useBlockchainTime";

import { useMemo } from "react";
import { ExternalLink } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import type { Address } from "viem";
import { Panel } from "@/components/app/ui/Panel";
import {
  currentEpoch,
  formatEpochWindow,
} from "@/lib/epochs";
import {
  fetchContributionProofs,
  type ContributionProofDto,
} from "@/lib/storage/client";
import { shortAddress } from "@/lib/web3/format";

type EpochGroup = {
  epoch: number;
  proofs: ContributionProofDto[];
};

function groupProofsByEpoch(
  proofs: ContributionProofDto[],
): EpochGroup[] {
  const byEpoch = new Map<number, ContributionProofDto[]>();
  for (const proof of proofs) {
    const list = byEpoch.get(proof.epoch) ?? [];
    list.push(proof);
    byEpoch.set(proof.epoch, list);
  }
  return [...byEpoch.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([epoch, items]) => ({
      epoch,
      proofs: [...items].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    }));
}

function formatSubmittedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ProofCard({
  proof,
  highlight,
}: {
  proof: ContributionProofDto;
  highlight: boolean;
}) {
  return (
    <article
      className={[
        "relative rounded-2xl border px-4 py-3",
        highlight
          ? "border-sage/50 bg-sage/15"
          : "border-forest/10 bg-cream/50",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-sm font-bold text-forest break-words">
            {proof.title}
          </p>
          <p className="m-0 mt-1 font-mono text-[11px] text-mute">
            {shortAddress(proof.contributor)}
            {highlight ? " · you" : ""}
            {" · "}
            {formatSubmittedAt(proof.createdAt)}
          </p>
        </div>
      </div>
      {proof.summary?.trim() ? (
        <p className="m-0 mt-2 text-sm leading-relaxed text-mute break-words [overflow-wrap:anywhere]">
          {proof.summary}
        </p>
      ) : null}
      {proof.proofText?.trim() ? (
        <p className="m-0 mt-2 whitespace-pre-wrap font-mono text-xs text-forest/80 break-words [overflow-wrap:anywhere]">
          {proof.proofText}
        </p>
      ) : null}
      {proof.proofUrl ? (
        <a
          href={proof.proofUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-forest hover:underline"
        >
          Open proof <ExternalLink className="size-3.5 shrink-0" aria-hidden />
        </a>
      ) : null}
    </article>
  );
}

function ThreadBody({
  groups,
  epochNow,
  viewer,
  emptyMessage,
}: {
  groups: EpochGroup[];
  epochNow: number;
  viewer: string | undefined;
  emptyMessage: string;
}) {
  if (groups.length === 0) {
    return <p className="m-0 text-sm text-mute">{emptyMessage}</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => {
        const isCurrent = group.epoch === epochNow;
        return (
          <section key={group.epoch} className="flex flex-col gap-3">
            <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-forest/10 pb-2">
              <h3 className="m-0 text-sm font-bold text-forest">
                Proof week {group.epoch}
              </h3>
              {isCurrent ? (
                <span className="inline-flex items-center min-h-6 px-2 rounded-full bg-sage/30 text-[11px] font-bold text-forest-deep">
                  Current
                </span>
              ) : null}
              <span className="font-mono text-[11px] text-mute">
                {formatEpochWindow(group.epoch)}
              </span>
              <span className="font-mono text-[11px] text-mute">
                · {group.proofs.length} submission
                {group.proofs.length === 1 ? "" : "s"}
              </span>
            </header>

            <ol className="m-0 p-0 list-none flex flex-col gap-3 border-l border-forest/15 pl-4 ml-1">
              {group.proofs.map((proof) => (
                <li key={proof.id} className="relative">
                  <span
                    className="absolute -left-[21px] top-4 h-2.5 w-2.5 rounded-full border-2 border-forest/30 bg-white"
                    aria-hidden
                  />
                  <ProofCard
                    proof={proof}
                    highlight={Boolean(
                      viewer &&
                        proof.contributor.toLowerCase() ===
                          viewer.toLowerCase(),
                    )}
                  />
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

export function ProofThread({
  campaign,
  onSubmitClick,
  mode = "all",
  variant = "page",
}: {
  campaign: Address;
  onSubmitClick?: () => void;
  /** `all` = public campaign feed; `mine` = connected wallet only. */
  mode?: "all" | "mine";
  /** `page` wraps in Panel; `embedded` is bare content for drawers. */
  variant?: "page" | "embedded";
}) {
  const chainId = useChainId();
  const { address } = useAccount();
  const blockchainTime = useBlockchainTimeMs();
  const epochNow =
    blockchainTime == null
      ? -1
      : currentEpoch(Math.floor(blockchainTime / 1000));

  const proofsQuery = useQuery({
    queryKey: ["campaign-proofs", chainId, campaign, "thread"],
    queryFn: () => fetchContributionProofs(campaign, chainId),
    staleTime: 10_000,
  });

  const filteredProofs = useMemo(() => {
    const all = proofsQuery.data?.proofs ?? [];
    if (mode !== "mine") return all;
    if (!address) return [];
    const key = address.toLowerCase();
    return all.filter((p) => p.contributor.toLowerCase() === key);
  }, [address, mode, proofsQuery.data?.proofs]);

  const groups = useMemo(
    () => groupProofsByEpoch(filteredProofs),
    [filteredProofs],
  );

  const emptyMessage =
    mode === "mine"
      ? address
        ? "You have not submitted any proofs for this campaign yet."
        : "Connect a wallet to see your proof history."
      : "No content proofs yet. Open Proofs to submit a trackable link for this Proof Week.";

  const intro =
    mode === "mine" ? (
      <p className="m-0 text-sm text-mute">
        Your submissions for this campaign, newest proof week first. Current
        proof week{" "}
        {epochNow < 0 ? (
          "Loading blockchain time…"
        ) : (
          <>
            <span className="font-mono font-semibold text-forest">{epochNow}</span>
            {" · "}
            {formatEpochWindow(epochNow)}.
          </>
        )}
      </p>
    ) : (
      <p className="m-0 text-sm text-mute">
        Verified content submissions for this campaign, newest first. Current
        Proof Week{" "}
        {epochNow < 0 ? (
          "Loading blockchain time…"
        ) : (
          <>
            <span className="font-mono font-semibold text-forest">{epochNow}</span>
            {" · "}
            {formatEpochWindow(epochNow)}.
          </>
        )}
      </p>
    );

  const content = (
    <div
      className={
        variant === "embedded"
          ? "flex flex-col gap-4"
          : "flex flex-col gap-4 px-5 py-4"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {intro}
        {onSubmitClick && mode === "all" ? (
          <button
            type="button"
            onClick={onSubmitClick}
            className="inline-flex items-center justify-center min-h-10 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest hover:border-forest/30"
          >
            Submit proof
          </button>
        ) : null}
      </div>

      {!proofsQuery.data?.configured && !proofsQuery.isLoading ? (
        <p className="m-0 text-xs font-semibold text-tan">
          Storage offline — set DATABASE_URL to enable the proof thread.
        </p>
      ) : null}

      {proofsQuery.isLoading ? (
        <p className="m-0 text-sm text-mute">Loading proofs…</p>
      ) : proofsQuery.isError ? (
        <p className="m-0 text-sm text-mute">
          Could not load proofs
          {proofsQuery.error instanceof Error
            ? `: ${proofsQuery.error.message}`
            : "."}
        </p>
      ) : (
        <ThreadBody
          groups={groups}
          epochNow={epochNow}
          viewer={address}
          emptyMessage={emptyMessage}
        />
      )}
    </div>
  );

  if (variant === "embedded") return content;
  return (
    <Panel title={mode === "mine" ? "Your proofs" : "Content proofs"}>
      {content}
    </Panel>
  );
}
