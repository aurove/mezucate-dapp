export type FaqItem = {
  question: string;
  answer: string;
};

export type FaqGroup = {
  id: string;
  label: string;
  items: FaqItem[];
};

export const faqGroups: FaqGroup[] = [
  {
    id: "general",
    label: "General & yield mechanics",
    items: [
      {
        question:
          "How is Mezucate different from traditional UGC platforms or Web3 quest tools?",
        answer:
          "Traditional UGC agencies burn your cash upfront with no guarantee of reach, while Web3 quest boards flood your project with low-effort bot spam. Mezucate lets you fund continuous creator campaigns using DeFi yield—keeping your principal intact—while rewarding only verified, high-impact content across TikTok, X, YouTube, Reels, and Substack.",
      },
      {
        question: "Do I really keep 100% of my principal?",
        answer:
          "Yes. When you deposit BTC, MEZO, or MUSD into a campaign via Aurove Earn, your underlying deposit stays liquid and withdrawable. Only the generated yield—plus any direct MUSD boosts you choose to add—is distributed to creators.",
      },
      {
        question: "Can I withdraw my principal whenever I want?",
        answer:
          "Yes. Campaign deposits have no lock. You can withdraw your principal at any time. Yield already allocated to winning creators stays reserved until they claim.",
      },
      {
        question:
          "What happens if a campaign doesn't generate enough yield right away?",
        answer:
          "Sponsors and brands can jumpstart any campaign pool with an instant MUSD boost alongside their yield-generating deposit, so creators have immediate rewards to compete for from Day 1.",
      },
      {
        question: "Is Mezucate only for Mezo projects?",
        answer:
          "No. Any Web3 or fintech brand can launch a brief for content on TikTok, X, YouTube, Reels, Substack, or another trackable platform. Campaign yield currently runs through Mezo Earn via Aurove.",
      },
    ],
  },
  {
    id: "brands",
    label: "For Web3 & fintech brands",
    items: [
      {
        question: "What types of content can we request from creators?",
        answer:
          "Anything you can track and verify. Brands use Mezucate for 60-second TikTok and Reels product walkthroughs, YouTube tutorials, X deep-dive threads, Substack reviews, and referral-tracked signups.",
      },
      {
        question: "How do we ensure we only pay for quality content?",
        answer:
          "Campaigns run in 7-day Proof Weeks with a capped number of winner seats. At the end of the week, your team reviews verified submission links and live engagement metrics, then allocates rewards strictly to the creators who moved the needle.",
      },
    ],
  },
  {
    id: "sponsors",
    label: "For yield sponsors & community backers",
    items: [
      {
        question: "Why would I sponsor a campaign for a project I don't own?",
        answer:
          "If you hold a project's token, use their app, or invested in their round, their growth benefits you. Mezucate lets you route surplus yield from your idle assets to fund their creator marketing—without donating or selling a single token of your principal.",
      },
    ],
  },
  {
    id: "creators",
    label: "For creators & contributors",
    items: [
      {
        question: "How do I get paid, and in what currency?",
        answer:
          "When a brand selects your submission as a winning proof, you can claim your reward in Id20 and cash out directly to liquid MUSD stablecoins inside the app.",
      },
      {
        question: "How do I submit work to a campaign?",
        answer:
          "Open a live brief, connect a wallet, and submit a public proof—usually a link plus a short note—during the current 7-day Proof Week. Campaign owners review those submissions before allocating rewards.",
      },
      {
        question: "Why are winner seats limited per Proof Week?",
        answer:
          "Capped seats protect serious creators from competing against thousands of low-effort bot accounts. Fewer seats mean higher payouts for creators who put real effort into storytelling, video production, and distribution.",
      },
    ],
  },
];

export const faqItems = faqGroups.flatMap((group) => group.items);
