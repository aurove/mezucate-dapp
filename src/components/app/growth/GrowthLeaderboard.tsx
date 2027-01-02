"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { TablePager } from "@/components/app/ui/TablePager";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";

const LEADERBOARD_PAGE_SIZE = 10;

type LeaderboardRow = {
  rank: number;
  wallet: `0x${string}`;
  level: number | null;
  levelName: string;
  percentile: number | null;
  lifetimeScore: string | null;
};

type LeaderboardResponse = {
  configured: boolean;
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  rows: LeaderboardRow[];
  you: LeaderboardRow | null;
  error?: string;
};

export function GrowthLeaderboard() {
  const chain = getAppChain();
  const { address, isConnected } = useAccount();
  const connectedWallet = isConnected && address ? address : null;
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: ["growth-leaderboard", chain.id, page, connectedWallet],
    staleTime: 15_000,
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<LeaderboardResponse> => {
      const params = new URLSearchParams({
        chainId: String(chain.id),
        page: String(page),
        pageSize: String(LEADERBOARD_PAGE_SIZE),
      });
      if (connectedWallet) params.set("wallet", connectedWallet);
      const res = await fetch(`/api/growth/leaderboard?${params}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as LeaderboardResponse;
      if (!res.ok) {
        throw new Error(json.error || "Failed to load leaderboard");
      }
      return json;
    },
  });

  const youOnPage = Boolean(
    connectedWallet &&
      query.data?.rows.some(
        (row) => row.wallet.toLowerCase() === connectedWallet.toLowerCase(),
      ),
  );

  if (query.isLoading && !query.data) {
    return (
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">Leaderboard</h2>
        <p className="m-0 text-sm text-mute">Loading ranks…</p>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">Leaderboard</h2>
        <p className="m-0 text-sm text-red-700">
          {query.error instanceof Error
            ? query.error.message
            : "Could not load the leaderboard."}
        </p>
      </section>
    );
  }

  const data = query.data;
  if (!data?.configured) {
    return null;
  }

  const you = connectedWallet ? data.you : null;
  const youPage =
    you != null ? Math.floor((you.rank - 1) / data.pageSize) : null;

  return (
    <section className="rounded-2xl border border-forest/10 bg-white overflow-hidden">
      <div className="px-5 py-4 sm:px-6 border-b border-forest/10">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">Leaderboard</h2>
        <p className="m-0 text-sm text-mute leading-relaxed">
          Every Mezucate wallet in storage, ranked by lifetime activity level.
        </p>
        {you && !youOnPage ? (
          <p className="m-0 mt-2 text-sm text-forest">
            You are ranked #{you.rank} of {data.total}
            {youPage != null && youPage !== page ? (
              <>
                {" · "}
                <button
                  type="button"
                  onClick={() => setPage(youPage)}
                  className="font-semibold underline underline-offset-2"
                >
                  Jump to your rank
                </button>
              </>
            ) : null}
          </p>
        ) : you ? (
          <p className="m-0 mt-2 text-sm text-forest">
            You are ranked #{you.rank} of {data.total}
          </p>
        ) : connectedWallet ? (
          <p className="m-0 mt-2 text-sm text-mute">
            Your connected wallet is not in storage yet.
          </p>
        ) : null}
      </div>

      {data.total === 0 ? (
        <p className="m-0 px-5 py-6 text-sm text-mute">No users in storage yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-forest/10 text-mute">
                  <th className="py-2 px-4 sm:px-5 font-semibold">Rank</th>
                  <th className="py-2 pr-3 font-semibold">User</th>
                  <th className="py-2 pr-4 sm:pr-5 font-semibold">Level</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => {
                  const isYou =
                    Boolean(connectedWallet) &&
                    row.wallet.toLowerCase() === connectedWallet?.toLowerCase();
                  return (
                    <tr
                      key={row.wallet}
                      className={[
                        "border-b border-forest/5",
                        isYou ? "bg-sage/15" : "",
                      ].join(" ")}
                    >
                      <td className="py-3 px-4 sm:px-5 font-mono text-xs text-forest">
                        #{row.rank}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="inline-flex items-center gap-2">
                          <span className="font-mono text-xs text-forest">
                            {shortAddress(row.wallet)}
                          </span>
                          {isYou ? (
                            <span className="inline-flex items-center min-h-6 px-2 rounded-full text-[11px] font-bold bg-forest text-cream">
                              You
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="py-3 pr-4 sm:pr-5">
                        <span className="inline-flex items-center min-h-7 px-2.5 rounded-full text-[11px] font-bold bg-sage/30 text-forest-deep">
                          {row.levelName}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePager
            page={data.page}
            total={data.total}
            pageSize={data.pageSize}
            onPageChange={setPage}
            label="Users"
          />
        </>
      )}
    </section>
  );
}
