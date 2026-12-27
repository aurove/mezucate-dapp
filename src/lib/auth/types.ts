export type MatchboxUser = {
  /** Pairwise subject — unique per Matchbox app + environment. Prefer walletAddress for identity. */
  sub: string;
  walletAddress: string | null;
  walletNetwork: "mezo" | "mezo-testnet" | null;
  discordId: string | null;
  discordUsername: string | null;
  discordDisplayName: string | null;
  discordAvatarUrl: string | null;
  discordJoinedAt: string | null;
};

export type AuthSessionPayload = {
  user: MatchboxUser;
  accessToken: string;
  refreshToken: string | null;
  /** Unix ms when the access token should be treated as expired. */
  accessTokenExpiresAt: number;
};

export type PublicAuthSession = {
  authenticated: boolean;
  user: MatchboxUser | null;
  configured: boolean;
  /** Server policy: proofs require Matchbox Discord membership. */
  matchboxProofGate: boolean;
};
