"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useChainId, useWalletClient } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  currentEpoch,
  formatEpochWindow,
} from "@/lib/epochs";
import {
  fetchContributionProofs,
  submitContributionProof,
} from "@/lib/storage/client";
import { shortAddress } from "@/lib/web3/format";
import { notify } from "@/lib/notifications";
import type { Address } from "viem";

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
  const queryClient = useQueryClient();
  const epoch = currentEpoch();

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [proofText, setProofText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const proofsQuery = useQuery({
    queryKey: ["campaign-proofs", chainId, campaign, epoch],
    queryFn: () => fetchContributionProofs(campaign, chainId, epoch),
    staleTime: 10_000,
  });

  const myProof = useMemo(() => {
    if (!address || !proofsQuery.data?.proofs) return null;
    return (
      proofsQuery.data.proofs.find(
        (p) => p.contributor.toLowerCase() === address.toLowerCase(),
      ) ?? null
    );
  }, [address, proofsQuery.data?.proofs]);

  const canSubmit =
    isConnected &&
    Boolean(walletClient && address) &&
    !myProof &&
    Boolean(title.trim()) &&
    Boolean(proofUrl.trim() || proofText.trim()) &&
    !submitting;

  const onSubmit = async () => {
    if (!walletClient || !address) return;
    setSubmitting(true);
    try {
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
      notify.success("Proof submitted", `Epoch ${epoch}`);
      setTitle("");
      setSummary("");
      setProofUrl("");
      setProofText("");
      await queryClient.invalidateQueries({
        queryKey: ["campaign-proofs", chainId, campaign],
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
          Contributors submit one proof per Mezo/Aurove epoch (
          <span className="font-mono">timestamp / 1 week</span>). Current epoch{" "}
          <span className="font-mono text-forest font-semibold">{epoch}</span>
          {" · "}
          {formatEpochWindow(epoch)}.
        </p>

        {!proofsQuery.data?.configured ? (
          <p className="m-0 text-xs font-semibold text-tan">
            Storage offline — set DATABASE_URL to enable proofs.
          </p>
        ) : null}

        {myProof ? (
          <div className="rounded-xl border border-sage/40 bg-sage/15 px-4 py-3">
            <p className="m-0 text-sm font-bold text-forest">
              You already submitted for epoch {epoch}
            </p>
            <p className="m-0 mt-1 text-sm text-mute">{myProof.title}</p>
            {myProof.proofUrl ? (
              <a
                href={myProof.proofUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex mt-2 text-xs font-semibold text-forest hover:underline"
              >
                Open proof ↗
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
                placeholder="What did you ship this week?"
                className={fieldClass()}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Summary</span>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                rows={3}
                placeholder="Short note for the creator"
                className={`${fieldClass()} min-h-[88px] py-3`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Proof URL</span>
              <input
                value={proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                placeholder="https://…"
                className={fieldClass()}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="mono-label text-tan">Proof text (optional)</span>
              <textarea
                value={proofText}
                onChange={(e) => setProofText(e.target.value)}
                rows={2}
                placeholder="Paste hashes, PR links, or notes"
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
              <button
                type="button"
                disabled={!canSubmit || !proofsQuery.data?.configured}
                onClick={() => void onSubmit()}
                className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50 disabled:pointer-events-none"
              >
                {submitting ? "Signing…" : "Submit proof for this epoch"}
              </button>
            )}
          </div>
        )}

        <div className="border-t border-forest/10 pt-4">
          <p className="mono-label text-tan m-0 mb-3">
            Epoch {epoch} submissions
          </p>
          {proofsQuery.isLoading ? (
            <p className="m-0 text-sm text-mute">Loading proofs…</p>
          ) : (proofsQuery.data?.proofs.length ?? 0) === 0 ? (
            <p className="m-0 text-sm text-mute">No proofs yet this epoch.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col gap-2">
              {proofsQuery.data!.proofs.map((proof) => (
                <li
                  key={proof.id}
                  className="rounded-xl border border-forest/10 bg-cream/40 px-3 py-3"
                >
                  <div className="flex justify-between gap-2">
                    <p className="m-0 text-sm font-bold text-forest">
                      {proof.title}
                    </p>
                    <span className="font-mono text-[11px] text-mute">
                      {shortAddress(proof.contributor)}
                    </span>
                  </div>
                  {proof.summary ? (
                    <p className="m-0 mt-1 text-xs text-mute">{proof.summary}</p>
                  ) : null}
                  {proof.proofUrl ? (
                    <a
                      href={proof.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex mt-2 text-xs font-semibold text-forest hover:underline"
                    >
                      Proof ↗
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
  );

  if (embedded) return body;
  return <Panel title="Weekly contribution proofs">{body}</Panel>;
}
