# DISCLAIMER

**This is not legal advice. This document is a risk notice for a pre-alpha software project. Have qualified counsel review it before any public release, deployment, or commercial use.**

## 1. Private pre-alpha software

Motto V1 is experimental software under development. It is not production software. It may contain defects, incomplete features, insecure code, and incorrect documentation. Do not use it to publish, sell, buy, or distribute real content; do not use it with real funds; do not rely on it for any important purpose.

Nothing in this repository is an offer, solicitation, promise, warranty, or representation of any service, product, investment, security, financial instrument, or legal relationship.

## 2. Software only; no operator

Motto is intended to be non-custodial software. The authors and contributors do not operate the marketplace, hold reader or publisher funds, hold wallet keys, control purchases, select publishers, select agents, host publisher content, or guarantee delivery.

The software may interact with public networks and services, including Sei, Arweave, wallets, RPC providers, gateways, and Tor. Those systems are independent. Their availability, correctness, security, and legal status are not controlled by the authors.

## 3. No custody; irreversible transactions

Wallet keys and funds are controlled by the user’s wallet. Transactions on Sei are irreversible. Arweave storage is intended to be permanent. A mistaken payment, wrong key, wrong address, lost wallet, lost seed phrase, or lost chapter key may be unrecoverable.

No contributor can reverse a transaction, recover a wallet, recover a lost key, delete Arweave data, or force an agent to release a key.

## 4. Content responsibility

Publishers are solely responsible for the content they publish, their rights to publish it, and compliance with applicable law. Readers are responsible for how they use content.

The project does not review, approve, moderate, curate, or remove publisher content. There is no platform takedown process. If content is unlawful or infringing, the person who published it and the person who uploaded it to Arweave are responsible.

Do not use this software to publish, store, distribute, or request illegal content, including content that sexualizes minors, infringes intellectual property, violates privacy, or is otherwise prohibited by applicable law.

Because Arweave is designed for permanent storage, assume that anything uploaded cannot be deleted.

## 5. Independent agents; no service level

Agents are independent parties authorized by publishers. They are not employees, agents, partners, or representatives of the authors or contributors.

Agents are trusted with chapter-key access. A publisher who authorizes an agent accepts that the agent can decrypt the publisher’s chapters and may leak them. V1 has no on-chain bond, arbiter, or proof that a released key is correct. A buyer may detect a bad release, but V1 provides no automatic on-chain refund or punishment for it.

Agent availability is not guaranteed. “SLA” estimates are predictions from public history and self-reported availability, not contractual guarantees. If no authorized agent releases a key, the buyer may refund after the protocol’s refund delay.

## 6. Privacy limitations

The Reader PWA is explicitly non-private. Its IP is visible to Sei RPCs, Arweave gateways, wallet providers, and any proxy.

The native client defaults to anonymous mode, which routes Sei and Arweave traffic through Tor, but Tor is not anonymity. With anonymous mode off, it connects directly and the contacted services see the user’s IP address. The ISP can see Tor usage and may attempt timing correlation. Wallet addresses, purchases, amounts, timing, chapter IDs, agent addresses, and on-chain links are public. Wallet providers, RPC providers, and gateways may see IP addresses or metadata outside the project’s control.

No contributor guarantees anonymity, pseudonymity, unlinkability, confidentiality of metadata, or freedom from surveillance.

## 7. Smart contract and cryptographic risk

The Sei contracts are intended to be immutable and non-upgradeable. A defect may permanently lock, misallocate, or lose funds. An audit reduces some risk but does not eliminate it. Cryptographic designs, including HPKE, X25519, signatures, and content encryption, may contain implementation or protocol flaws.

Do not deploy to mainnet or use real funds before an independent security audit and a documented remediation pass.

## 8. No warranty

To the maximum extent permitted by applicable law, the software, documentation, designs, and repository contents are provided **“as is”** and **“as available,” without warranties of any kind**, whether express, implied, statutory, or otherwise, including warranties of merchantability, fitness for a particular purpose, title, non-infringement, accuracy, security, availability, or freedom from defects.

No contributor warrants that the software will be uninterrupted, error-free, secure, lawful in any jurisdiction, or compatible with any wallet, network, gateway, or service.

## 9. Limitation of liability

To the maximum extent permitted by applicable law, the authors, contributors, maintainers, and copyright holders are not liable for any direct, indirect, incidental, special, consequential, exemplary, or punitive damages, or for any loss of funds, data, content, keys, access, revenue, goodwill, or opportunity, arising from or related to the software, documentation, repository, or any use of them.

This includes loss caused by smart contract defects, wallet loss, key loss, wrong-key release, agent failure, network failure, gateway failure, Arweave permanence, Tor correlation, IP disclosure, content disputes, or third-party services.

## 10. Indemnity

To the maximum extent permitted by applicable law, you agree to indemnify and hold harmless the authors, contributors, maintainers, and copyright holders from claims, damages, liabilities, costs, and expenses, including reasonable legal fees, arising from your use of the software, your content, your transactions, or your violation of law or third-party rights.

## 11. No fiduciary, partnership, or agency relationship

Nothing in this repository creates a fiduciary duty, partnership, joint venture, employment, agency, or similar relationship. No contributor owes any duty to any reader, publisher, agent, wallet provider, or other party.

## 12. Regulatory, tax, and sanctions responsibility

You are responsible for determining whether your use of the software, wallets, tokens, content, or payments is lawful in your jurisdiction. This includes copyright, privacy, consumer protection, tax, sanctions, export control, and financial regulation.

Nothing here is financial, investment, tax, accounting, or legal advice.

## 13. No license

No license is granted at this stage. The repository is public but pre-alpha, and no license is granted. Do not copy, distribute, sublicense, or use it outside the project without written permission from the copyright holder.

## 14. Contact

Security reports, legal notices, and serious abuse reports may be sent to the repository maintainers through the private repository. This contact is for the software project only. It is not a content moderation channel, a takedown service, a wallet recovery service, or a customer support desk.

## 15. Changes

This disclaimer may change as the project develops. The current version in the repository is the applicable version. Continued use after a change does not create any warranty, duty, or liability.

**Again: this is not legal advice. It is a project risk notice. Obtain professional legal review before public release or real-money deployment.**
