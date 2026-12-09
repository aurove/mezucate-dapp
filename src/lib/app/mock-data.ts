export type CampaignStatus = "Live" | "Ending" | "New" | "Closed";

export type Campaign = {
  id: string;
  title: string;
  body: string;
  status: CampaignStatus;
  seats: string;
  yieldLabel: string;
  role?: string;
  unallocLabel?: string;
};

export type ClaimItem = {
  id: string;
  title: string;
  sub: string;
  amount: string;
  status: "ready" | "claimed" | "pending";
};

export const MOCK_CAMPAIGNS: Campaign[] = [
  {
    id: "matsnet-builders",
    title: "Matsnet Builders Week",
    body: "Ship on Mezo testnet. Creators pick quality builders each weekly epoch.",
    status: "Live",
    seats: "8 seats",
    yieldLabel: "42.0 mUSD pool",
    role: "Creator · BTC Earn yield",
    unallocLabel: "42.0 mUSD unalloc",
  },
  {
    id: "mezo-voices",
    title: "Mezo Voices",
    body: "Content and community that moves the needle for Mezo dApps.",
    status: "Live",
    seats: "5 seats",
    yieldLabel: "19.2 mUSD pool",
    role: "Community sponsor",
    unallocLabel: "19.2 mUSD unalloc",
  },
  {
    id: "bridge-stories",
    title: "Bridge Stories",
    body: "Explain bridging to newcomers. Limited seats keep the bar high.",
    status: "Ending",
    seats: "12 seats",
    yieldLabel: "8.5 mUSD pool",
    role: "Ended last epoch",
    unallocLabel: "0 claimable",
  },
  {
    id: "earn-explained",
    title: "Earn Explained",
    body: "Help people understand liquid locked Earn positions via Aurove.",
    status: "New",
    seats: "6 seats",
    yieldLabel: "27.0 mUSD pool",
    role: "Education",
    unallocLabel: "27.0 mUSD unalloc",
  },
];

export const MOCK_SPONSORED = MOCK_CAMPAIGNS.filter((c) =>
  ["matsnet-builders", "mezo-voices", "bridge-stories"].includes(c.id),
).map((c) =>
  c.id === "bridge-stories" ? { ...c, status: "Closed" as const } : c,
);

export const MOCK_CLAIMS_READY: ClaimItem[] = [
  {
    id: "claim-matsnet",
    title: "Matsnet Builders Week",
    sub: "Allocated · ready to claim",
    amount: "12.40 mUSD",
    status: "ready",
  },
  {
    id: "claim-voices",
    title: "Mezo Voices",
    sub: "Allocated · ready to claim",
    amount: "4.50 mUSD",
    status: "ready",
  },
];

export const MOCK_CLAIMS_HISTORY: ClaimItem[] = [
  {
    id: "hist-bridge",
    title: "Bridge Stories",
    sub: "Claimed 2 epochs ago",
    amount: "8.00 mUSD",
    status: "claimed",
  },
];

export const DISCOVER_FILTERS = [
  "Live",
  "Ending soon",
  "New",
  "High pool",
] as const;
