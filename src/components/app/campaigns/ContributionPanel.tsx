"use client";

import { useBlockchainTimeMs } from "@/lib/web3/useBlockchainTime";
import { getBlockchainSeconds } from "@/lib/web3/blockchain-time";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useChainId, useWalletClient } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import { useAuth } from "@/lib/auth/provider";
import {
  currentEpoch,
  formatEpochWindow,
} from "@/lib/epochs";
import { links } from "@/lib/links";
import {
  evaluateProofDiscordEligibility,
  proofDiscordGateMessage,
  PROOF_DISCORD_MIN_MEMBERSHIP_DAYS,
} from "@/lib/storage/discord-eligibility";
import {
  fetchContributionProofs,
  submitContributionProof,
} from "@/lib/storage/client";
import { notify } from "@/lib/notifications";
import type { Address } from "viem";
import { ProofThread } from "./ProofThread";

function fieldClass() {
  return "w-full min-h-11 px-4 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30";
}

export function ContributionPanel({
  campaign,
  embedded = false,
}: {
  campaign: Address;
  embedded?: boolean;
}) {
  const chainId = useChainId();
  const { address, isConnected } = useAccount();
  const { data: walletClient } = useWalletClient();
  const { openDrawer } = useUserDrawer();
  const {
    user,
    authenticated,
    loading: authLoading,
    loginHref,
    matchboxProofGate,
  } = useAuth();
  const queryClient = useQueryClient();
  const blockchainTime = useBlockchainTimeMs();
  const epoch =
    blockchainTime == null
      ? null
      : currentEpoch(Math.floor(blockchainTime / 1000));

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [proofText, setProofText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Shared with ProofThread query key so submits refresh both feeds.
  const proofsQuery = useQuery({
    queryKey: ["campaign-proofs", chainId, campaign, "thread"],
    queryFn: () => fetchContributionProofs(campaign, chainId),
    staleTime: 10_000,
  });

  const myProof = useMemo(() => {
    if (!address || !proofsQuery.data?.proofs) return null;
    return (
      proofsQuery.data.proofs.find(
        (p) =>
          p.epoch === epoch &&
          p.contributor.toLowerCase() === address.toLowerCase(),
      ) ?? null
    );
  }, [address, epoch, proofsQuery.data?.proofs]);

  const discordGate = useMemo(
    () =>
      evaluateProofDiscordEligibility({
        discordId: authenticated ? user?.discordId : null,
        discordJoinedAt: authenticated ? user?.discordJoinedAt : null,
        matchboxWallet: authenticated ? user?.walletAddress : null,
        contributorWallet: address ?? null,
        nowMs: blockchainTime ?? undefined,
      }),
    [address, authenticated, user, blockchainTime],
  );

  const discordGateOk = !matchboxProofGate || discordGate.ok;

  const storageOffline =
    proofsQuery.isSuccess && proofsQuery.data?.configured === false;

  const canSubmit =
    isConnected &&
    epoch != null &&
    Boolean(walletClient && address) &&
    !myProof &&
    discordGateOk &&
    Boolean(title.trim()) &&
    Boolean(proofUrl.trim() || proofText.trim()) &&
    !submitting &&
    !storageOffline;

  const submitDisabledReason = useMemo(() => {
    if (!isConnected) return null;
    if (storageOffline) {
      return "Proof storage is offline.";
    }
    if (!walletClient || !address) {
      return "Reconnect your wallet to sign the proof.";
    }
    if (matchboxProofGate && !discordGate.ok) {
      return proofDiscordGateMessage(discordGate);
    }
    if (!title.trim()) {
      return "Add a title to enable submit.";
    }
    if (!proofUrl.trim() && !proofText.trim()) {
      return "Add a proof URL or proof text to enable submit.";
    }
    return null;
  }, [
    address,
    discordGate,
    isConnected,
    matchboxProofGate,
    proofText,
    proofUrl,
    storageOffline,
    title,
    walletClient,
  ]);

  const onSubmit = async () => {
    if (!walletClient || !address) return;
    setSubmitting(true);
    try {
      const epoch = currentEpoch(await getBlockchainSeconds());
      await submitContributionProof({
        walletClient,
        account: address,
        chainId,
        campaign,
        epoch,
        title: title.trim(),
        summary: summary.trim(),
        proofUrl: proofUrl.trim(),
        proofText: proofText.trim(),
      });
      notify.success("Proof submitted", `Proof week ${epoch}`);
      setTitle("");
      setSummary("");
      setProofUrl("");
      setProofText("");
      await queryClient.invalidateQueries({
        queryKey: ["campaign-proofs", chainId, campaign],
      });
      await queryClient.invalidateQueries({
        queryKey: ["campaign-proof-counts", chainId],
      });
    } catch (error) {
      notify.error(
        "Could not submit proof",
        error instanceof Error ? error.message : "Request failed",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const body = (
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="m-0 text-sm text-mute leading-relaxed">
          Creators submit one proof per 7-day Proof Week (
          <span className="font-mono">timestamp / 1 week</span>, same cadence as
          Mezo/Aurove RewardsBook). Current proof week{" "}
          {epoch == null ? (
            <span>Loading blockchain time…</span>
          ) : (
            <>
              <span className="font-mono text-forest font-semibold">{epoch}</span>
              {" · "}
              {formatEpochWindow(epoch)}.
            </>
          )}{" "}
          Brands reward last week’s verified
          submissions in the following week.
          {matchboxProofGate ? (
            <>
              {" "}
              Submitting requires a Matchbox-linked{" "}
              <a
                href={links.mezo}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-forest hover:underline"
              >
                Mezo
              </a>{" "}
              Discord membership of at least {PROOF_DISCORD_MIN_MEMBERSHIP_DAYS}{" "}
              days.
            </>
          ) : (
            <> Submitting requires a connected wallet signature.</>
          )}
        </p>

        {proofsQuery.isPending ? (
          <p className="m-0 text-xs font-semibold text-mute">Loading proofs…</p>
        ) : null}
        {proofsQuery.isError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="m-0 text-xs font-semibold text-tan">
              Couldn't load proofs.
            </p>
            <button
              type="button"
              onClick={() => void proofsQuery.refetch()}
              className="inline-flex items-center justify-center min-h-8 px-3 rounded-full border border-forest/15 bg-white text-[12px] font-semibold text-forest hover:border-forest/30"
            >
              Retry
            </button>
          </div>
        ) : null}
        {storageOffline ? (
          <p className="m-0 text-xs font-semibold text-tan">
            Proof storage is offline.
          </p>
        ) : null}

        {matchboxProofGate && !authLoading && isConnected && !discordGate.ok ? (
          <div className="rounded-xl border border-tan/50 bg-tan/10 px-4 py-3">
            <p className="m-0 text-sm font-bold text-forest">
              Mezo Discord membership required
            </p>
            <p className="m-0 mt-1 text-sm text-mute leading-relaxed">
              {proofDiscordGateMessage(discordGate)}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {discordGate.reason === "link_matchbox" ||
              discordGate.reason === "missing_discord_id" ||
              discordGate.reason === "missing_join_date" ? (
                <a
                  href={loginHref("/app/settings")}
                  className="inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
                >
                  Link Matchbox
                </a>
              ) : null}
              {discordGate.reason === "wallet_mismatch" ? (
                <button
                  type="button"
                  onClick={openDrawer}
                  className="inline-flex items-center justify-center min-h-10 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
                >
                  Switch wallet
                </button>
              ) : null}
              <Link
                href="/app/settings"
                className="inline-flex items-center justify-center min-h-10 px-4 rounded-full border border-forest/15 bg-white text-[13px] font-semibold text-forest hover:border-forest/30"
              >
                Open Settings
              </Link>
            </div>
          </div>
        ) : null}

        {myProof ? (
          <div className="rounded-xl border border-sage/40 bg-sage/15 px-4 py-3">
            <p className="m-0 text-sm font-bold text-forest">
              You already submitted for proof week {epoch}
            </p>
            <p className="m-0 mt-1 text-sm text-mute">{myProof.title}</p>
            {myProof.proofUrl ? (
              <a
                href={myProof.proofUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-forest hover:underline"
              >
                Open proof <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </a>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What content did you publish this week?"
                className={fieldClass()}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Summary</span>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                rows={3}
                placeholder="Short note for the brand"
                className={`${fieldClass()} min-h-[88px] py-3`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Proof URL</span>
              <input
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="TikTok, X, YouTube, Reels, or Substack URL"
                className={fieldClass()}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Proof text (optional)</span>
              <textarea
                value={proofText}
                onChange={(e) => setProofText(e.target.value)}
                rows={2}
                placeholder="Views, engagement notes, or extra links"
                className={`${fieldClass()} min-h-[72px] py-3`}
              />
            </label>
            {!isConnected ? (
              <button
                type="button"
                onClick={openDrawer}
                className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold"
              >
                Connect wallet
              </button>
            ) : (
              <div className="flex flex-col gap-1.5 self-start">
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => void onSubmit()}
                  aria-describedby={
                    submitDisabledReason ? "submit-proof-disabled-reason" : undefined
                  }
                  className="inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50 disabled:pointer-events-none"
                >
                  {submitting ? "Signing…" : "Submit this week’s content proof"}
                </button>
                {submitDisabledReason ? (
                  <p
                    id="submit-proof-disabled-reason"
                    className="m-0 max-w-sm text-xs font-semibold text-tan leading-snug"
                  >
                    {submitDisabledReason}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        )}

        <div className="border-t border-forest/10 pt-4">
          <p className="mono-label text-tan m-0 mb-3">Your proof thread</p>
          <ProofThread
            campaign={campaign}
            mode="mine"
            variant="embedded"
          />
        </div>
      </div>
  );

  if (embedded) return body;
  return <Panel title="Weekly content proofs">{body}</Panel>;
}
