# Privacy Policy

**Last updated:** 28 December 2026

## 1. Who we are

Mezucate (the "Service", "we", "us") is a performance-verified UGC marketplace for Web3 and fintech brands, available at https://mezucate.me. Campaign owners direct yield-funded rewards to creators who submit trackable content. Yield infrastructure currently runs on the Mezo network via Aurove.

Mezucate is an independent open-source project. It is **not a registered legal entity** in any country. It is built and run by its contributors, and its source code is public at https://github.com/aurove/mezucate. Because there is no company behind the project, the maintainers of the project act as the data controller for personal data processed through the Service. We have not appointed a Data Protection Officer and have no postal address to publish.

**How to contact us.** For now we use public channels only:

- X: send a direct message to @Mezucate (https://x.com/Mezucate)
- GitHub: open an issue at https://github.com/aurove/mezucate/issues

A dedicated privacy email address will be added to this policy when it exists. Please do not post personal data, wallet-ownership proofs or identity documents in a public issue or post. Section 11 explains how to make a request privately.

The Service currently runs on the Mezo testnet (chain ID 31611). Testnet assets have no monetary value, but the personal data described below is processed in the same way.

## 2. What this policy covers

This policy covers the Mezucate website and application. It does not cover the smart contracts themselves (the CampaignFactory and PositionRegistry contracts and the campaign contracts they create), which are public and run on a blockchain that we do not control. It also does not cover third-party sites, wallets or services that we link to, such as your wallet provider, Google, Matchbox, Discord, X, Telegram, or the Mezo network.

## 3. Important: blockchain data is public and permanent

When you send a transaction (for example creating a campaign, depositing, donating, allocating rewards or claiming), the transaction and your wallet address are recorded on the Mezo blockchain. This data is public, is copied across many independent computers, and cannot be altered or deleted by us or anyone else. Because of this, we cannot honour a request to erase on-chain data. This limits your rights of erasure and rectification for on-chain data (see section 11).

A wallet address is a pseudonymous identifier. We treat it as personal data whenever it can be linked to you, for example when you link a Gmail, Matchbox or Discord account, contact us, or when we combine it with other information.

## 4. What data we collect

We aim to collect as little as possible. We do not ask for your name, phone number or postal address. We ask for a Gmail address only when you sign in with Google to link a wallet.

### 4.1 Data you provide or generate by using the Service

| Data | When | Where it is kept |
| --- | --- | --- |
| Wallet address and chain ID | When you connect a wallet and call our servers (for example to load your referral status, dashboard or proofs) | Our database for features that store it; browser memory otherwise |
| Wallet signatures | When you sign a message to submit a contribution proof, edit campaign details or confirm a referral | We store the result of the action, not your private key. We never ask for your private key or seed phrase |
| Campaign name and description | When a campaign creator saves campaign details | Our database (public in the app) |
| Contribution proofs: title, summary, proof link or text, contributor address, campaign, week | When you submit a weekly proof | Our database (visible to other users of the campaign) |
| Referral data: referral code, referrer address, referred address, status, timestamp | When you open an invite link or confirm a referral | Our database; the code is also kept in your browser (see our Cookie Policy) |
| Optional Matchbox link: wallet address and network, a Matchbox-specific user identifier, Discord ID, Discord username, display name, avatar link and the date you joined the Mezo Discord (as permitted by the scopes you approve) | Only if you choose "Link Matchbox" in Settings | Our database (keyed by wallet address) and an encrypted session cookie |
| Gmail Google account: email address, Google/Supabase user identifier, and the wallet you link to it | When you sign in with Google and link a wallet in Settings. A linked Gmail wallet is required to post proofs, create a campaign, and use the optional testnet faucet | Our database and Supabase Auth session cookies |
| Messages you send us | When you contact us by email, X or Telegram | Our email system and those platforms |

### 4.2 Data from the blockchain

We read public event data from the Mezo network (for example campaign creation, position minting, reward allocation and claim events) and store a copy in our database so that the application can load quickly. This includes wallet addresses, amounts, transaction hashes and block numbers.

### 4.3 Data collected automatically

- Server and hosting logs. Our hosting provider (Vercel) processes technical request data such as IP address, browser and device type, requested pages and timestamps to deliver and secure the Service. The application code itself does not store IP addresses. Vercel keeps its logs for the period set by the hosting plan we use, and we do not export them.
- Blockchain connection data. Your browser connects to a public Mezo RPC endpoint to read blockchain data and to submit transactions you sign. By default the Service uses the public Mezo RPC endpoints (rpc.test.mezo.org on testnet, rpc-internal.mezo.org on mainnet). The operator of those endpoints can see your IP address and the addresses you query, and its own privacy policy applies. Your wallet may use a different RPC endpoint of its own.
- Analytics data (only with your consent). If you accept analytics, Google Analytics 4 collects usage data described in section 8. If you reject, we do not load Google Analytics.
- Essential browser storage. Cookies and local storage that keep you signed in, remember your wallet connection and your preferences. See our Cookie Policy.

### 4.4 Data we do not collect

We do not knowingly collect special categories of personal data, government identifiers, payment card details, or precise location. We do not sell personal data. We do not use your data for advertising and do not enable Google advertising features.

## 5. Why we use your data and our legal bases

| Purpose | Data | Legal basis (NDPA 2023 s. 25 / GDPR Art. 6) |
| --- | --- | --- |
| Run the application: show campaigns, record proofs, calculate points and rewards, process referrals | Wallet address, proofs, referral data, indexed blockchain data | Providing the features you ask for when you connect a wallet and use the Service, and legitimate interests in operating it |
| Optionally link your Matchbox / Discord identity (Settings) | Matchbox and Discord data | Your consent, which you can withdraw by unlinking |
| Require a Gmail-linked wallet before proofs, campaign creation, and the optional testnet faucet | Gmail address, Google user identifier, linked wallet, faucet claim times | Providing the features you ask for, and legitimate interests in limiting abuse of proofs, campaign creation, and the faucet |
| Keep the Service secure, prevent abuse and fraudulent referrals | Wallet address, IP address, logs | Legitimate interests |
| Measure and improve how the Service is used (reach, pages, device types) | Analytics data | Your consent (cookie banner) |
| Respond to your messages and requests | Contact details and message content | Legitimate interests |
| Comply with law, respond to lawful requests, handle disputes | Any relevant data | Legal obligation; legitimate interests |

Where we rely on legitimate interests, we balance them against your rights and interests. You can object (see section 11).

## 6. Who we share data with

We share personal data only with providers that help us run the Service, and when the law requires.

| Recipient | Role | Purpose |
| --- | --- | --- |
| Vercel Inc. | Processor (hosting) | Host the website and APIs; request logs |
| Hosted PostgreSQL database provider | Processor | Store campaign, proof, referral, indexed blockchain, Matchbox profile, Gmail wallet-link and faucet cooldown data. We do not currently name the provider in this policy; ask us through the channels above if you need it |
| Google LLC / Google Ireland Limited | Processor (analytics), only after consent; independent controller / identity provider if you sign in with Google | Google Analytics 4; Google sign-in |
| Supabase | Processor | Google sign-in sessions and the hosted database when that deployment uses Supabase |
| Matchbox ID (id.matchbox.markets) | Independent controller / identity provider | Authenticate you if you link Matchbox |
| Mezo public RPC endpoints | Independent infrastructure | Read blockchain data and broadcast your signed transactions |
| Your wallet provider (and WalletConnect / Reown, only if the deployment you use has it enabled) | Independent controller | Connect your wallet |
| Authorities and professional advisers | Controller / recipient | Where required by law or to protect rights |

We do not sell or share personal data for cross-context behavioural advertising.

## 7. International transfers

Our providers operate in several countries, including the United States (the site is served from Vercel infrastructure and analytics data goes to Google if you accept it). Where personal data leaves Nigeria, the EEA or the UK, we rely on the safeguards each provider offers under its published data processing terms, such as standard contractual clauses or a certified data transfer framework, and on your consent where the law requires it. Blockchain data is replicated globally by nature and is outside our control.

## 8. Analytics and cookies

We use Google Analytics 4 (measurement ID G-EMMXRLC1KN), but only if you click "Accept analytics" in our cookie banner. Until then, no Google Analytics script is loaded and no analytics cookies are set. You can change your choice at any time through "Cookie settings" in the footer.

When enabled, Google Analytics collects: pages viewed, approximate location derived from IP address (the IP address itself is not logged or stored in Google Analytics 4), browser and device information, referrer, session and engagement events, and a randomly generated client identifier stored in the _ga and _ga_EMMXRLC1KN cookies. The Google tag on our site is set up with Google signals and advertising personalisation turned off, sends page views without query strings, and we do not send wallet addresses, Matchbox or Discord identifiers or any other direct identifier to Google. Analytics data is retained in Google Analytics for 14 months and is then deleted automatically.

Our Cookie Policy lists every cookie and storage item and how to control them.

## 9. How long we keep data

| Data | Retention |
| --- | --- |
| Analytics data in Google Analytics | 14 months, then deleted automatically by Google Analytics |
| Matchbox profile data (wallet, Discord fields) | Until you ask us to delete it. We also aim to delete profiles with no activity for 12 months. There is no automatic deletion yet, so this review is done by hand |
| Gmail wallet link and faucet cooldown | Until you unlink Gmail or ask us to delete it |
| Contribution proofs, campaign metadata, referral records | 24 months after the campaign ends, because they support reward calculation and dispute handling |
| Indexed blockchain data | As long as the Service operates; it mirrors public data |
| Encrypted session cookie | Up to 30 days |
| Hosting and server logs | As set by our Vercel plan; we do not keep separate copies |
| Messages and support correspondence (X direct messages and GitHub issues) | 24 months, or as long as the platform keeps them. Public GitHub issues are kept by GitHub until deleted |
| Records of cookie consent choices | The choice is stored in your browser until you clear it or change it |

When retention ends we delete or anonymise the data, except where we must keep it by law.

## 10. Security

We protect personal data with measures proportionate to the risk, including HTTPS with HSTS, encryption of the session cookie (A256GCM), HTTP-only and secure cookie flags for sign-in cookies, wallet-signature checks for write actions, and access controls on our database and hosting accounts. No system is perfectly secure. The smart contracts have not yet had an independent security audit. If a personal data breach is likely to put your rights at risk, we will notify the Nigeria Data Protection Commission within 72 hours of becoming aware, and notify you without undue delay where the risk is high, as required by the NDPA and GDPR.

## 11. Your rights and how to use them

Depending on where you live, you may have the right to:

- be informed about how we use your data (this policy);
- access your data and receive a copy;
- correct inaccurate data;
- delete your data;
- restrict or object to processing, including processing based on legitimate interests and direct marketing;
- data portability;
- withdraw consent at any time (for example through "Cookie settings" or by unlinking Matchbox); withdrawal does not affect earlier lawful processing;
- not be subject to decisions based solely on automated processing that significantly affect you. Reward allocations are chosen and submitted by campaign creators. Referral eligibility for the Growth Campaign is checked automatically against a published activity-percentile rule (lifetime donation-adjusted avMEZOm allocations among scored wallets), and you can ask us to review the result;
- lodge a complaint with a regulator.

**How to exercise them.** We have no email address yet, so use one of our public channels, and keep personal data out of public view:

1. Send a short direct message to @Mezucate on X (https://x.com/Mezucate), or open a short GitHub issue at https://github.com/aurove/mezucate/issues with the title "Privacy request".
2. Say only what kind of request it is (for example access, deletion or correction). **Do not include your wallet address, Discord details or any ID in a public issue.**
3. We will reply with a way to continue privately, for example by moving to a direct message. In that private channel you tell us the wallet address you used, and where relevant the Matchbox or Discord account.
4. We may ask you to prove you control the wallet by signing a message we give you. We will not ask for your private key or seed phrase, and you should never share them.

We aim to respond within 30 days and do not charge a fee unless requests are manifestly excessive. When a dedicated privacy email is added, this section will be updated.

**Limits.** We cannot erase or change data recorded on a blockchain. We may keep data we need to meet legal duties or to defend legal claims. Deleting your off-chain profile may mean you lose eligibility for features that depend on it.

**Complaints.** In Nigeria, you may complain to the Nigeria Data Protection Commission (https://ndpc.gov.ng). In the EU or UK, you may complain to your local supervisory authority (in the UK, the Information Commissioner's Office).

### Region notes

- **Nigeria (NDPA 2023 and the NDPC GAID 2025).** We process personal data on a lawful basis, give you notice and a clear accept or reject choice before non-essential cookies, and honour your rights under the Act.
- **EU, EEA and UK.** The legal bases in section 5 follow Article 6 of the GDPR and UK GDPR. We obtain consent before non-essential cookies under the ePrivacy rules.
- **California (CCPA/CPRA).** We do not sell personal information and do not share it for cross-context behavioural advertising. California residents have the rights to know, delete, correct and limit use of sensitive information, and to not be discriminated against for exercising them. We treat a browser Global Privacy Control signal as a request to opt out of analytics. The CCPA applies only to businesses that meet its thresholds; we will honour California requests where it applies to us.

## 12. Children

The Service is intended for adults. It is not directed at anyone under 18, and we do not knowingly collect personal data from children. If you believe a child has provided data to us, contact us through the channels in section 1 and we will delete it.

## 13. Changes to this policy

We will update this policy when our practices change, for example if we add new analytics tools or collect new data. The date at the top shows the latest version. For material changes we will give prominent notice in the Service and, where required, ask for consent again.

## 14. Contact

Mezucate (an independent open-source project, not a registered legal entity)
X direct message: @Mezucate (https://x.com/Mezucate)
GitHub issues: https://github.com/aurove/mezucate/issues
A dedicated privacy email will be added here when available. Please do not post wallet addresses tied to personal requests in public channels; see section 11 for how to make a request privately.
