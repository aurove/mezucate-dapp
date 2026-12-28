# Cookie Policy

**Last updated:** 28 December 2026

## 1. What this policy covers

This policy explains the cookies and similar browser storage (such as local storage) used on https://mezucate.me, why we use them, and how you can control them. It supplements our Privacy Policy.

We use two categories:

- **Strictly necessary:** needed to provide the feature you ask for (for example signing in, remembering your wallet connection, or remembering your cookie choice). These do not need consent.
- **Analytics:** used to understand how the Service is used. These are off by default and are used only if you click "Accept analytics".

We do not use advertising or marketing cookies.

## 2. Your choices

When you first visit, a banner asks you to accept or reject analytics. "Accept analytics" and "Reject analytics" have equal prominence, and nothing is pre-selected. You can change your choice at any time with "Cookie settings" in the footer. If you reject or withdraw, we stop using Google Analytics and delete the Google Analytics cookies we can access. You can also clear cookies in your browser settings, and browsers that send a Global Privacy Control signal are treated as rejecting analytics.

## 3. Cookies and storage we use

### 3.1 Strictly necessary

| Name | Provider | Purpose | Category | Duration |
| --- | --- | --- | --- | --- |
| mz_consent (local storage) | Mezucate (first party) | Remembers your cookie choice and the policy version | Strictly necessary | Until you clear it or change it |
| mz_session (cookie) | Mezucate (first party) | Encrypted, HTTP-only sign-in session, set only if you link Matchbox | Strictly necessary | Up to 30 days |
| Supabase Auth cookies (names starting with sb-) | Mezucate (first party), set by Supabase Auth | Keep you signed in with Google after you choose Sign in with Google | Strictly necessary | Session / refresh, as set by Supabase Auth |
| mz:faucet:<Google user id> (local storage) | Mezucate (first party) | Remembers when this Gmail account can next request the optional testnet faucet | Strictly necessary for the faucet feature | Until you clear it |
| mz_oauth_state, mz_oauth_nonce, mz_oauth_verifier, mz_oauth_return (cookies) | Mezucate (first party) | Protect the Matchbox sign-in flow against forgery and return you to the right page | Strictly necessary | 10 minutes |
| mz_ref (cookie) and mz_ref_code (local storage) | Mezucate (first party) | Remember the referral code from an invite link you opened until you confirm it or it is cleared | Strictly necessary for the referral feature you opened | Cookie up to 30 days; local storage until cleared |
| wagmi.store, wagmi.recentConnectorId, wagmi.injected.connected, wagmi.<wallet>.disconnected (cookies) | Mezucate (first party), set by the wagmi wallet library | Remembers your wallet connection state so you stay connected between pages | Strictly necessary | Session (deleted when you close the browser) |
| mz:matchbox-link-banner-dismissed (local storage) | Mezucate (first party) | Remembers that you dismissed the optional Matchbox prompt | Strictly necessary (preference you asked for) | Until you clear it |
| mz:campaign-meta:<campaign address> (local storage) | Mezucate (first party) | Keeps campaign name and description you entered, as a fallback when our server storage is unavailable | Strictly necessary | Until you clear it |
| WalletConnect / Reown keys such as wc@2:* (local storage, IndexedDB) | WalletConnect (Reown) | Wallet connection sessions. Present only if WalletConnect is enabled in the deployment you use and you choose it | Strictly necessary | Until you disconnect or clear storage |

### 3.2 Analytics (only after you accept)

| Name | Provider | Purpose | Category | Duration |
| --- | --- | --- | --- | --- |
| _ga | Google LLC (Google Analytics 4) | Distinguishes unique visitors with a random identifier | Analytics | We set this to 13 months (Google's default is 2 years) |
| _ga_EMMXRLC1KN | Google LLC (Google Analytics 4) | Keeps session state for our GA4 data stream | Analytics | We set this to 13 months (Google's default is 2 years) |

Google Analytics may receive your IP address when your browser contacts Google servers, but Google Analytics 4 does not log or store IP addresses. We do not turn on Google signals or ad personalisation. Learn more in [Google's privacy policy](https://policies.google.com/privacy), and you can use the [Google Analytics opt-out browser add-on](https://tools.google.com/dlpage/gaoptout).

## 4. Third-party content

We self-host our fonts and do not load fonts, scripts or trackers from third-party advertising networks. Your wallet extension and the Mezo RPC servers are separate services that operate under their own policies.

## 5. Changes

If we add new cookies or tools, we will update this table and ask for consent again where required.

## 6. Contact

Questions about this policy: send a direct message to @Mezucate on X (https://x.com/Mezucate) or open an issue at https://github.com/aurove/mezucate/issues. Do not post personal data publicly. A dedicated privacy email will be added when available. Mezucate is an independent open-source project and not a registered legal entity.
