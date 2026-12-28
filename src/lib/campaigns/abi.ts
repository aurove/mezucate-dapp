/** Live Matsnet ballot factory. Keep for leftover share claims and migration ops. */
export const LEGACY_CAMPAIGN_FACTORY = {
  31611: {
    address: "0x04aa089A3B1EC7f75EBE1D280224dA21C9B8856A",
    implementation: "0x39B712922279D45ea09c90A6E662FE4Df5be8f76",
    registry: "0xB5048d82d945E11de7F1BeDbbE6933d0ccf568d6",
    deploymentBlock: 17328089,
  },
} as const;

export function getLegacyCampaignFactory(chainId: number) {
  return LEGACY_CAMPAIGN_FACTORY[
    chainId as keyof typeof LEGACY_CAMPAIGN_FACTORY
  ];
}

export const legacyCampaignCreatedEvent =
  "event CampaignCreated(address indexed campaign, address indexed id20, address indexed gauge, uint256 maxRecipients, address creator, bytes32 salt)" as const;

export const campaignCreatedEvent =
  "event CampaignCreated(address indexed campaign, address indexed id20, address indexed gauge, address creator, bytes32 salt)" as const;

export const yieldAllocatedEvent =
  "event YieldAllocated(address indexed recipient, uint256 amount)" as const;

export const yieldClaimedEvent =
  "event YieldClaimed(address indexed recipient, uint256 amount)" as const;

export const merkleRoundPublishedEvent =
  "event MerkleRoundPublished(uint256 indexed roundId, bytes32 root, uint256 totalAmount)" as const;

export const merkleSettledEvent =
  "event MerkleSettled(uint256 indexed roundId, uint256 indexed index, address indexed account, uint256 amount)" as const;

export const rewardsClaimedEvent =
  "event RewardsClaimed(address indexed account, uint256 amount)" as const;

export const gaugeRewardsClaimedEvent =
  "event GaugeRewardsClaimed(address indexed caller, uint256 claimed, uint256 unallocatedYield)" as const;

export const erc20TransferEvent =
  "event Transfer(address indexed from, address indexed to, uint256 value)" as const;

export const positionMintedEvent =
  "event PositionMinted(uint256 indexed tokenId, address indexed vault, address indexed to, uint256 amount)" as const;

const campaignVaultAbi = [
  {
    type: "function",
    name: "creator",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "asset",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "id20",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "gauge",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "registry",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "totalPrincipal",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allocatedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "unallocatedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "accruedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "deposit",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [{ name: "tokenId", type: "uint256" }],
  },
  {
    type: "function",
    name: "donate",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [{ name: "received", type: "uint256" }],
  },
  {
    type: "function",
    name: "withdraw",
    stateMutability: "nonpayable",
    inputs: [
      { name: "tokenId", type: "uint256" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "claimGaugeRewards",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [{ name: "claimed", type: "uint256" }],
  },
] as const;

/** Pre-Merkle Campaign clones: ballot allocateRewards / shareOf / claim. */
export const legacyCampaignAbi = [
  ...campaignVaultAbi,
  {
    type: "function",
    name: "maxRecipients",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "shareOf",
    stateMutability: "view",
    inputs: [{ name: "recipient", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allocateRewards",
    stateMutability: "nonpayable",
    inputs: [
      { name: "recipients_", type: "address[]" },
      { name: "amounts", type: "uint256[]" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [{ name: "recipient", type: "address" }],
    outputs: [{ name: "total", type: "uint256" }],
  },
] as const;

export const legacyCampaignFactoryAbi = [
  {
    type: "function",
    name: "create",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id20_", type: "address" },
      { name: "gauge_", type: "address" },
      { name: "maxRecipients_", type: "uint256" },
    ],
    outputs: [{ name: "campaign", type: "address" }],
  },
  {
    type: "function",
    name: "createDeterministic",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id20_", type: "address" },
      { name: "gauge_", type: "address" },
      { name: "maxRecipients_", type: "uint256" },
      { name: "salt", type: "bytes32" },
    ],
    outputs: [{ name: "campaign", type: "address" }],
  },
  {
    type: "event",
    name: "CampaignCreated",
    inputs: [
      { name: "campaign", type: "address", indexed: true },
      { name: "id20", type: "address", indexed: true },
      { name: "gauge", type: "address", indexed: true },
      { name: "maxRecipients", type: "uint256", indexed: false },
      { name: "creator", type: "address", indexed: false },
      { name: "salt", type: "bytes32", indexed: false },
    ],
  },
] as const;

/** Merkle-only Campaign clones from the current factory implementation. */
export const campaignAbi = [
  ...campaignVaultAbi,
  {
    type: "function",
    name: "merkleRoundCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "publishMerkleRound",
    stateMutability: "nonpayable",
    inputs: [
      { name: "root", type: "bytes32" },
      { name: "totalAmount", type: "uint256" },
    ],
    outputs: [{ name: "roundId", type: "uint256" }],
  },
  {
    type: "function",
    name: "settleMerkle",
    stateMutability: "nonpayable",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "index", type: "uint256" },
      { name: "account", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "proof", type: "bytes32[]" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "settleMerkleBatch",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "leaves",
        type: "tuple[]",
        components: [
          { name: "roundId", type: "uint256" },
          { name: "index", type: "uint256" },
          { name: "account", type: "address" },
          { name: "amount", type: "uint256" },
          { name: "proof", type: "bytes32[]" },
        ],
      },
    ],
    outputs: [{ name: "settled", type: "uint256" }],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "amount", type: "uint256" }],
  },
  {
    type: "function",
    name: "claimable",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "reclaimMerkleRemainder",
    stateMutability: "nonpayable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [{ name: "remainder", type: "uint256" }],
  },
  {
    type: "function",
    name: "isMerkleClaimed",
    stateMutability: "view",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "index", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "merkleRounds",
    stateMutability: "view",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [
      { name: "root", type: "bytes32" },
      { name: "total", type: "uint256" },
      { name: "claimed", type: "uint256" },
      { name: "active", type: "bool" },
    ],
  },
] as const;

export const campaignFactoryAbi = [
  {
    type: "function",
    name: "create",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id20_", type: "address" },
      { name: "gauge_", type: "address" },
    ],
    outputs: [{ name: "campaign", type: "address" }],
  },
  {
    type: "function",
    name: "createDeterministic",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id20_", type: "address" },
      { name: "gauge_", type: "address" },
      { name: "salt", type: "bytes32" },
    ],
    outputs: [{ name: "campaign", type: "address" }],
  },
  {
    type: "event",
    name: "CampaignCreated",
    inputs: [
      { name: "campaign", type: "address", indexed: true },
      { name: "id20", type: "address", indexed: true },
      { name: "gauge", type: "address", indexed: true },
      { name: "creator", type: "address", indexed: false },
      { name: "salt", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const erc20Abi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "transferFrom",
    stateMutability: "nonpayable",
    inputs: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
] as const;

export const positionRegistryAbi = [
  {
    type: "function",
    name: "amountOf",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "vaultOf",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "ownerOf",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;
