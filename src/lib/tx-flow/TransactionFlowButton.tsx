"use client";

import {
  forwardRef,
  useImperativeHandle,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";
import type { Address } from "viem";
import contracts from "@/contracts/registry";
import { notify } from "@/lib/notifications";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  matchboxMismatchNotifyBody,
  useMatchboxWalletGate,
} from "@/lib/auth/matchbox-wallet";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";
import { bindStepResultsStore, executePreparedWriteStep } from "./execute";
import { getParsedError } from "./getParsedError";
import type { TxFlowBuilder, TxStep, TxStepResult } from "./types";

type Props = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children" | "onClick" | "onError"
> & {
  steps: TxStep[] | TxFlowBuilder;
  children: ReactNode;
  disabled?: boolean;
  onComplete?: (results: TxStepResult[]) => void;
  onError?: (err: string, resultsSoFar: TxStepResult[]) => void;
};

export type TransactionFlowButtonHandle = {
  run: () => Promise<void>;
};

const btnClass =
  "inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50 disabled:pointer-events-none transition-colors";

const TransactionFlowButton = forwardRef<TransactionFlowButtonHandle, Props>(
  function TransactionFlowButton(
    {
      steps,
      children,
      className = "",
      disabled,
      onComplete,
      onError,
      type = "button",
      ...props
    },
    ref,
  ) {
    const { address, isConnected } = useAccount();
    const chainId = useChainId();
    const publicClient = usePublicClient();
    const { writeContractAsync } = useWriteContract();
    const queryClient = useQueryClient();
    const { openDrawer } = useUserDrawer();
    const appChain = getAppChain();
    const { isMismatch, matchboxWallet } = useMatchboxWalletGate();

    const [running, setRunning] = useState(false);
    const [activeLabel, setActiveLabel] = useState<string | null>(null);

    const onWrongNetwork = isConnected && chainId !== appChain.id;

    const handleClick = async () => {
      if (!isConnected || !address) {
        openDrawer();
        notify.info("Connect wallet", "Connect a signing wallet to continue.");
        return;
      }
      if (isMismatch && matchboxWallet) {
        openDrawer();
        notify.info(
          "Wallet must match Matchbox",
          matchboxMismatchNotifyBody(shortAddress(matchboxWallet)),
        );
        return;
      }
      if (onWrongNetwork) {
        openDrawer();
        notify.info(
          "Wrong network",
          `Switch to ${appChain.name} in the account drawer.`,
        );
        return;
      }
      if (!publicClient || running || disabled) return;

      const results: TxStepResult[] = [];

      try {
        const ctx = {
          account: address as Address,
          chainId,
          publicClient,
          writeAsync: writeContractAsync,
          contracts,
          notify,
          queryClient,
        };

        const builtSteps =
          typeof steps === "function"
            ? steps({ account: ctx.account, chainId: ctx.chainId })
            : steps;

        bindStepResultsStore(ctx, results);
        setRunning(true);
        setActiveLabel(null);

        for (const step of builtSteps) {
          if (step.displayLabelBtn) setActiveLabel(step.label);

          const res =
            step.type === "write"
              ? await executePreparedWriteStep(step, ctx)
              : await step.run(ctx);

          if (res === "skip") {
            results.push({ key: step.key, label: step.label, skipped: true });
            continue;
          }

          results.push({
            key: step.key,
            label: step.label,
            hash: res.hash,
            receipt: res.receipt,
            skipped: false,
          });
        }

        onComplete?.(results);
      } catch (error) {
        const parsed = getParsedError(error);
        notify.error(activeLabel ?? "Transaction failed", parsed);
        onError?.(parsed, results);
      } finally {
        setRunning(false);
        setActiveLabel(null);
      }
    };

    useImperativeHandle(ref, () => ({ run: handleClick }));

    const label = running && activeLabel ? activeLabel : children;

    return (
      <button
        {...props}
        type={type}
        className={[btnClass, className].filter(Boolean).join(" ")}
        onClick={type === "submit" ? undefined : () => void handleClick()}
        disabled={running || disabled}
        aria-busy={running}
      >
        {!isConnected
          ? "Connect wallet"
          : isMismatch
            ? "Switch to Matchbox wallet"
            : onWrongNetwork
              ? `Switch to ${appChain.name}`
              : label}
      </button>
    );
  },
);

export default TransactionFlowButton;
