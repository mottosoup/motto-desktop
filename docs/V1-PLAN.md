# Motto V1 — Final Plan

Status: implementation plan for review. Updated after wallet, agent, free-chapter, and reputation decisions. No production code is changed by this document.

## 0. Decisions

1. Reader PWA only; normal browser; HTTPS to Sei and Arweave; explicitly non-private.
2. Native desktop reader/publisher only; no native mobile.
3. The PWA uses external wallets through WalletConnect. The native app uses an encrypted local wallet for Sei and Arweave; Motto never receives the keys.
4. All native app traffic defaults to anonymous mode over Tor. A sidebar toggle can disable anonymous mode and connect directly. V1 auto-updates from signed public GitHub releases with manual fallback.
5. Publisher can go offline after publish.
6. The publisher app selects agents automatically. The publisher sets no agent, capacity, or SLA slider.
7. The only extra publisher choice is a toggle: also act as a public agent for other publishers.
8. Authorized agents are Tor-only key-release agents. They do not serve chapter bytes.
9. Agents are trusted with chapter-key access. A bad release has no on-chain recourse in V1.
10. No reader agent, Seed & Earn, Iroh, P2P, onion fast path, or bridge in V1.
11. Sei and Arweave are the only required boundary.
12. 95% publisher, 5% fulfilling agent. No treasury.
13. No platform discovery, moderation, featured content, platform agents, index, relay, or support beyond software defects.
14. Invite means the publisher shares a link externally, for example on Facebook. There is no platform invite system.
15. The mottosoup website is out of scope and is not changed by this work.

If any of these is rejected, the plan changes before code.

## 1. Product contract

- One wallet is one identity. It may read, publish, and optionally act as an agent. It is not a store, tenant, team, or role account.
- Publishers publish directly; readers follow publishers.
- Publisher onboarding is invite-only as a social policy. The contract cannot enforce an allowlist.
- No public publisher discovery, global marketplace feed, featured publisher, or featured content.
- No store, tenant, team, membership, role, or admin console.
- No platform treasury.
- No platform-run agents, indexers, relays, or bridges.
- No platform content moderation or publisher restriction.
- A monitored legal/abuse contact exists for the software project only.
- No support beyond software defects.
- Clients are open source.
- No native mobile.
- Comments, chat, and community are out of scope.

## 2. Clients and wallets

### 2.1 Reader PWA

- Normal browser. Reader only.
- HTTPS directly to Sei RPC and Arweave gateways.
- PWA uses external wallets; native uses an encrypted local wallet.
- No Iroh, WebRTC, WebTransport, onion, bridge, or native code.
- No publishing or upload surface.
- Explicitly non-private.
- No wallet means no purchase. The PWA shows install/connect guidance; it does not create a wallet.

### 2.2 Native desktop client

- Windows, macOS, and Linux.
- Reader and publisher roles in one app.
- PWA: WalletConnect or a wallet app deep link.
- Native: encrypted local wallet; keys decrypt only while unlocked.
- Anonymous mode (default) routes native app traffic through Tor: Sei RPC, Arweave gateways, signing broadcasts, prices, covers, and update checks/downloads.
- Turning anonymous mode off uses direct connections and shows a warning. No silent clearnet fallback.
- The agent service remains Tor-only.
- No inbound clearnet listener.
- Signed auto-update from the public GitHub repository, with user approval before install.
- No native mobile.
- No app-managed wallet.

### 2.3 Wallet limitations

Native privacy is qualified:

> Native Motto traffic uses Tor in anonymous mode (the default). With anonymous mode off, native traffic connects directly and exposes the user's IP. The PWA uses ordinary HTTPS; WalletConnect traffic is controlled by the wallet provider.

There is no seed generation, no seed storage, and no wallet recovery by Motto.

A user with no wallet cannot buy paid chapters. They must install a wallet or use a platform where a wallet is available.

V1 supports EOA secp256k1 wallets only. Smart-contract wallets and EIP-1271 signature validation are not supported until later.

## 3. Trust boundaries

```text
Reader PWA ──HTTPS──┐
                    ├── Sei (settlement, entitlements, key release)
Reader native ──Tor/direct──┤
                    └── Arweave (manifest, content, covers)

Publisher native ──Tor── Sei + Arweave
Agent service ──Tor── Sei + Arweave
```

Rules:

- No reader ever connects to a publisher.
- No reader ever connects to an agent.
- No publisher-to-agent runtime connection is required.
- Agents do not serve chapter bytes.
- No Iroh, P2P discovery, onion fast path, or HTTPS-to-Tor bridge.
- Sei and Arweave are the only required boundary.

## 4. Data responsibilities

### 4.1 Sei

Sei stores:

- publisher address,
- chapter ID and index,
- chapter manifest transaction ID and hash,
- content hash,
- plaintext hash for paid chapters,
- price, or a free flag,
- authorized agent addresses,
- purchase, entitlement, buyer HPKE key, wrapped key, refund state,
- agent offers and applications as events.

Sei does not store chapter bytes or full manifests.

### 4.2 Arweave

Arweave stores:

- publisher profile document,
- per-chapter signed manifest,
- encrypted paid content, or encrypted free content with a client-embedded default key or a publisher-selected password,
- cover and profile assets.

Gateways are availability layers, not trust anchors.

### 4.3 Index

Each client builds a local index from `getPublisherChapters(publisher)` and `ChapterPublished` events. There is no Motto-run index and no indexer service in V1.

## 5. Documents

### 5.1 Publisher profile

Signed canonical JSON:

```json
{
  "version": 1,
  "type": "motto.publisher",
  "publisher": "0x...",
  "handle": "display-name",
  "title": "Publisher display name",
  "bio": "optional",
  "cover": "ar://...",
  "signature": "0x..."
}
```

The signed payload is canonical JSON without `signature`. Signature is EIP-191 over the payload hash using the publisher key. Handles are display-only and not unique.

### 5.2 Chapter manifest

Each chapter has its own signed manifest.

Paid:

```json
{
  "version": 1,
  "type": "motto.chapter.paid",
  "publisher": "0x...",
  "chapterId": "0x...",
  "chapterIndex": 1,
  "title": "Chapter title",
  "price": "1000000000000000000",
  "content": "ar://...",
  "contentHash": "sha256:...",
  "plaintextHash": "sha256:...",
  "agents": [
    {
      "address": "0x...",
      "hpkePublicKey": "base64url-32-bytes",
      "keyGrant": "base64url-hpke-sealed-chapter-key"
    }
  ],
  "signature": "0x..."
}
```

Free:

```json
{
  "version": 1,
  "type": "motto.chapter.free",
  "publisher": "0x...",
  "chapterId": "0x...",
  "chapterIndex": 1,
  "title": "Chapter title",
  "price": "0",
  "content": "ar://...",
  "contentHash": "sha256:...",
  "signature": "0x..."
}
```

Rules:

- Canonical JSON (RFC 8785 JCS).
- Signed payload excludes `signature`.
- `chapterId = keccak256(abi.encode(uint256(chainId), address(contract), publisher, contentHash, uint64(chapterIndex)))`.
- For paid chapters, `contentHash = ciphertextHash`.
- For free chapters, `contentHash = plaintext image hash`.
- `manifestHash` is the hash of the signed payload.
- `manifestTxId` is the canonical 43-character base64url Arweave transaction ID decoded to 32 bytes.
- Clients verify manifest fields against on-chain values.
- Paid chapters require at least one agent and a key grant per agent.
- Maximum 10 agents. The app targets 5 agents by default, up to 5; fewer only if not enough agents accept or the coverage floor cannot be met.
- Free chapters have no agents and no key grants.
- A correction is a new chapter or new index. Duplicate indexes are ordered by highest `publishedAt`, then higher `chapterId`.

### 5.3 Links and invites

Publisher link:

```text
motto://publisher/0x.../ar://<profileTx>
```

Chapter link:

```text
motto://chapter/<chapterId>/ar://<manifestTx>
```

The publisher shares these links externally. There is no platform invite system and no discovery feed.

### 5.4 Agent descriptor

A public agent publishes a signed canonical JSON descriptor:

```json
{
  "version": 1,
  "type": "motto.agent",
  "address": "0x...",
  "hpkePublicKey": "base64url-32-bytes",
  "maxChapters": 50,
  "maxConcurrentReleases": 10,
  "maxOffersPerHour": 20,
  "availability": "2016 five-minute slots or always",
  "updatedAt": 0,
  "signature": "0x..."
}
```

The descriptor hash is referenced in applications and offers. Capacity is chapter grants, concurrency, offer rate, and availability, not GB of stored content.

### 5.5 Follows

Follows are local bookmarks. No follow transaction, no sync, no global graph.

## 6. Encryption and free content

### 6.1 Paid chapters

- Random 256-bit chapter key `K`.
- XChaCha20-Poly1305.
- Content AD:

```text
ad = abi.encode(
  keccak256("motto.v1.content"),
  uint256(chainId),
  address(contract),
  address publisher,
  uint64 chapterIndex,
  bytes32 plaintextHash
)
```

- Upload ciphertext to Arweave.
- `contentHash = sha256(ciphertext)`.
- `plaintextHash = sha256(plaintext)`.
- One ciphertext, not per-buyer content.
- Key grants per agent:

```text
grantInfo = abi.encode(
  keccak256("motto.v1.grant"),
  uint256(chainId),
  address(contract),
  bytes32 chapterId,
  address agent
)
keyGrant = HPKE.Seal(agentHpkePublicKey, K, grantInfo)
```

- Buyer wrap:

```text
info = abi.encode(
  keccak256("motto.v1.keywrap"),
  uint256(chainId),
  address(contract),
  bytes32 chapterId,
  address buyer,
  keccak256(buyerHpkePublicKey),
  bytes32 manifestHash
)
wrappedKey = HPKE.Seal(buyerHpkePublicKey, K, info)
```

- HPKE: DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, ChaCha20Poly1305, base mode.
- Use `abi.encode`, not `abi.encodePacked`.
- Shared cross-implementation test vectors, including non-canonical low-order X25519 encodings.

### 6.2 Free chapters

- Free chapters require no agent, purchase, or wallet.
- Upload XChaCha20-Poly1305 ciphertext to Arweave.
- The key is derived with PBKDF2-HMAC-SHA256 from a public client-embedded default password, or a publisher-selected chapter/comic password and a random per-chapter salt.
- `contentHash = sha256(ciphertext)`, `plaintextHash = sha256(plaintext)`.
- The signed manifest records the KDF salt, iteration count, access mode (`default` or `password`), and optional password scope/comic id.
- Publish a free chapter event on Sei for indexing.
- Clients prompt only for publisher-selected passwords; default-encrypted chapters unlock automatically.
- Default-key encryption is scanning and casual-copy resistance, not DRM: every client can decrypt it.
- Free content is public and permanent.
- Publisher is responsible for rights and legality.
- No platform takedown or moderation.

## 7. Sei contracts

### 7.1 Immutability

- No proxy.
- No admin.
- No owner.
- No pause.
- No upgrade.
- No fee switch.
- No treasury address.

### 7.2 State

```solidity
struct Chapter {
    address publisher;
    uint64 chapterIndex;
    bytes32 manifestTxId;
    bytes32 manifestHash;
    bytes32 contentHash;
    bytes32 plaintextHash;
    uint256 price;
    uint64 publishedAt;
    bool free;
    bool exists;
    address[] agents;
}

struct Purchase {
    address buyer;
    bytes32 chapterId;
    uint256 amount;
    bytes buyerHpkePublicKey;
    bytes wrappedKey;
    bytes pendingRewrapKey;
    uint64 purchasedAt;
    bool exists;
    bool released;
    bool refunded;
    bool rewrapPending;
}
```

Mappings:

- `chapterOffers[offerId]`
- `chapters[chapterId]`
- `purchases[chapterId][buyer]`
- `authorizedAgent[chapterId][agent]`
- `entitlement[chapterId][buyer]`
- `publisherChapterIds[publisher]` append-only

Read-only helper:

```solidity
getPublisherChapters(address publisher) returns (bytes32[] memory)
```

### 7.3 Publishing

```solidity
publishPaidChapter(
  bytes32 chapterId,
  uint64 chapterIndex,
  bytes32 manifestTxId,
  bytes32 manifestHash,
  bytes32 contentHash,
  bytes32 plaintextHash,
  uint256 price,
  address[] agents
)
```

- Publisher is `msg.sender`.
- Recompute and require `chapterId`.
- Price greater than zero.
- At least one agent, at most 10.
- Agents nonzero and unique.
- Store agents and `authorizedAgent`.
- Append to `publisherChapterIds`.
- Emits `ChapterPublished`.

```solidity
publishFreeChapter(
  bytes32 chapterId,
  uint64 chapterIndex,
  bytes32 manifestTxId,
  bytes32 manifestHash,
  bytes32 contentHash
)
```

- Publisher is `msg.sender`.
- Recompute and require `chapterId`.
- `free = true`, `price = 0`, no agents.
- Append to `publisherChapterIds`.
- Emits `ChapterPublished`.

Free chapters cannot be purchased.

### 7.4 Purchase and release

```solidity
purchase(bytes32 chapterId, bytes calldata buyerHpkePublicKey) payable
```

- Paid chapter only.
- Exact `msg.value == price`.
- Buyer must not be entitled.
- Buyer key must be 32 bytes, not all zero, not canonical low-order.
- Prior purchase:
  - released: revert.
  - pending: revert.
  - refunded: reset and allow re-purchase.
- Stores escrow, `exists`, `amount`.

```solidity
releaseKey(
  bytes32 chapterId,
  address buyer,
  bytes calldata buyerHpkePublicKey,
  bytes calldata wrappedKey
)
```

- Authorized agent only.
- Purchase exists, not released/refunded.
- Buyer key hash matches current purchase key.
- Store wrapped key, set entitlement, mark released before calls.
- Pay agent 5%, publisher 95%.
- Emits `KeyReleased`.

```solidity
refund(bytes32 chapterId, address buyer)
```

- `msg.sender == buyer`.
- Exists, not released, not refunded.
- `block.timestamp >= purchasedAt + REFUND_DELAY`.
- Set refunded before call; return `purchase.amount`.
- Once only.

```solidity
requestRewrap(bytes32 chapterId, bytes calldata newBuyerHpkePublicKey)
```

- `msg.sender == buyer`.
- Released and entitled.
- New key valid and not low-order.
- Store pending key, last-write-wins.

```solidity
fulfillRewrap(
  bytes32 chapterId,
  address buyer,
  bytes calldata newBuyerHpkePublicKey,
  bytes calldata wrappedKey
)
```

- Authorized agent.
- Released, pending rewrap.
- New key matches pending.
- Store new key and wrapped key; clear pending.
- No payment.

### 7.5 Agent offer events

Offers and applications are public coordination events, not escrow.

```solidity
openAgentOffer(
  bytes32 offerId,
  bytes32 chapterId,
  uint256 price,
  uint8 slots,
  uint64 expiresAt
)
```

- Publisher only.
- `offerId` must be unused.
- Emits `AgentOfferOpened`.

`applyForAgentOffer` and `withdrawAgentApplication` require an existing, unexpired offer. Withdrawal is allowed before expiry or before the chapter is published, whichever comes first.

```solidity
applyForAgentOffer(
  bytes32 offerId,
  bytes32 agentDescriptorHash,
  uint16 capacityUnits
)
```

- Agent only.
- Offer must exist and not be expired.
- No application fee. Normal gas only.
- Emits `AgentApplied`.

```solidity
withdrawAgentApplication(bytes32 offerId)
```

- Agent only, before offer expiry or chapter publication.
- Emits `AgentApplicationWithdrawn`.

No funds move in any of these calls. Gas goes to Sei validators, not Motto or the publisher. `openAgentOffer` requires a fresh `offerId`.

### 7.6 Constants and invariants

- `REFUND_DELAY = 7 days`.
- `AGENT_BPS = 500`.
- `BPS_DENOMINATOR = 10_000`.
- `MAX_AGENTS = 10`.

Invariants:

- Chapter cannot be overwritten.
- Free chapters cannot be purchased.
- A buyer cannot be charged twice while released.
- Refunded buyer can re-purchase.
- A purchase is refunded at most once.
- Only authorized agent releases.
- Release key must match current buyer key.
- Rewrap key must match pending key.
- Publisher gets `amount - agentAmount`; agent gets `agentAmount`.
- Contract balance is at least open escrow.
- No admin/upgrade/pause.
- `publisherChapterIds` is append-only.

## 8. Agent selection

### 8.1 Publisher sets nothing

The publisher app:

- computes the default agent set,
- opens/uses offers,
- ranks applications,
- selects up to 5 agents,
- seals grants,
- publishes the final chapter.

The human publisher only chooses whether to become a public agent.

### 8.2 Default selection

- Default target: 5 agents when available.
- Coverage floor: p = 0.95.
- Maximum on-chain agents: 10.
- The app uses the top-ranked known agents and an open-offer pool.
- If not enough accepted applicants, it retries or proceeds with fewer and shows lower predicted coverage.
- No slider.

### 8.3 Open offer

Flow:

1. Publisher app creates an open offer on Sei with chapter ID, price, slots, expiry.
2. Public agents watch Sei.
3. An agent applies only if it has capacity.
4. Application is a reputationally binding commitment if selected; there is no bond or on-chain penalty in V1.
5. Agent pays normal gas; no application fee.
6. Publisher app ranks applications and selects the best portfolio.
7. Selected agents receive key grants.
8. Final manifest and on-chain agent set are published.
9. Publisher goes offline.

The app may also send targeted offers to known top agents using the same schema.

### 8.4 Agent capacity

V1 agents do not store chapter bytes. Capacity means:

- max accepted chapter grants,
- max concurrent releases,
- max offers per hour,
- weekly availability windows,
- gas budget.

Storage is only keys and metadata, not GB of content.

The agent app chooses defaults from device capability and load. The agent can decline or auto-decline when full.

### 8.5 Public-agent toggle

Default publisher app:

- publishes its own chapters,
- selects public agents,
- does not accept other publishers’ chapters.

Toggle on:

- app also acts as a public agent,
- accepts offers from other publishers,
- earns 5% on fulfilled sales,
- must stay online,
- fulfills rewrap requests; fulfillment and latency count toward its score,
- rate-limits rewraps per buyer/chapter and caps their score impact to prevent spam,
- remains Tor-only,
- has no public IP.

UI:

> **Become a public agent**
> Accept chapters from other publishers and earn 5% when you fulfill a sale.
>
> Status: Probation or Active
> Capacity: automatic
> Availability: automatic
> You hold chapter keys. Only accept publishers you are willing to trust.

Do not say “get paid for keeping your device on.” Earnings happen only on fulfilled sales.

## 9. Reputation and SLA

### 9.1 Data

On Sei, track:

- offers opened,
- applications submitted,
- applications withdrawn,
- selected (derived from the final `ChapterPublished` agent set),
- key released,
- release latency,
- stale or failed release,
- rewrap requested,
- rewrap fulfilled,
- rewrap latency,
- refund.

### 9.2 Windows

One week = 2016 five-minute windows.

For each agent and window:

```text
p[agent][window] =
  smoothed(declared availability, applications, successful releases)
```

### 9.3 Score

Use a Beta lower confidence bound:

```text
completion_lcb = 5th percentile of Beta(successes + α, failures + β)
agent_score =
  completion_lcb
  - release_latency_penalty
  - failure_penalty
  - cold_start_penalty
  + availability_bonus
```

Do not use raw averages.

### 9.4 Selection

For each N = 1..5:

```text
coverage(S, w) = 1 - Π(1 - p[a][w])
```

Start with N = 5. If fewer than 5 agents accept, use the largest available set. The coverage floor is p = 0.95; five is the cap.

### 9.5 Cold start and probation

New public agents:

- start at low capacity,
- are eligible for one exploratory slot,
- can apply to open offers,
- are promoted after successful releases from at least 3 distinct publishers,
- self-dealing history is discounted.

Within the selected N, the app may reserve at most one slot for a probationary agent when risk permits. High-value chapters may use only proven agents; the total remains capped at 5.

### 9.6 Honest label

V1 has no bond or penalty. Call the result:

> “Predicted weekly availability.”

Not:

> “Guaranteed SLA.”

Real SLA requires a bond and slashing in a later trust system.

## 10. Publishing flow

1. Publisher encrypts paid content and free content, then prepares the signed manifest.
2. Uploads content to Arweave.
3. Computes `contentHash`, `plaintextHash`, and `chapterId`.
4. For paid chapters, app creates an agent offer.
5. Agents apply; app selects up to 5.
6. App seals key grants to selected agents.
7. App builds and signs the chapter manifest.
8. Uploads manifest to Arweave.
9. Calls `publishPaidChapter` or `publishFreeChapter` on Sei through the selected connection mode.
10. Verifies event and manifest binding.
11. Goes offline.

Publisher must stay online until offers, grants, manifest, and publish are done.

## 11. Purchase and delivery

### 11.1 Free chapter

1. Reader opens chapter.
2. Fetches manifest and content from Arweave.
3. Verifies hashes and publisher signature.
4. Reads.
5. No wallet, no purchase, no agent.

### 11.2 Paid chapter

1. Reader opens chapter.
2. Fetches and verifies manifest and content availability; caches content.
3. Generates buyer HPKE keypair; rejects low-order keys.
4. Calls `purchase` with exact SEI.
5. Sei emits purchase; funds escrowed.
6. Agent reads current state after finality.
7. Agent verifies purchase and current buyer key.
8. Agent decrypts its grant, wraps K to buyer.
9. Agent calls `releaseKey`.
10. Contract stores wrapped key, marks entitlement, pays 95/5.
11. Reader retrieves wrapped key, unwraps K.
12. Verifies content hash and plaintext hash, decrypts, stores locally.
13. Prompts backup of chapter key.

If buyer loses local HPKE key:

- `requestRewrap` + `fulfillRewrap` with an authorized agent.
- Restored wallet can enumerate entitlements, but reading needs backed-up keys or a successful rewrap.

Finality: finalized block if available, otherwise 5 confirmations.

## 12. Connection mode harness

- Tor daemon or Arti.
- SOCKS5 remote DNS in anonymous mode.
- Agent/self-host infrastructure: OS egress firewall.
- Desktop client: anonymous mode enforces the in-app proxy, with no direct sockets, no direct DNS, and no OS-firewall claim.
- No silent direct fallback. Turning anonymous mode off in the sidebar selects direct connections and warns that the user's IP is exposed.
- Sei, Arweave, price, cover, and update clients use the proxy in anonymous mode.
- Agent service remains Tor-only.
- No Iroh/P2P runtime.
- No telemetry.
- Fail closed in anonymous mode.
- Stream isolation.
- DNS-leak and traffic-leak tests for anonymous mode.

Operational:

- Some RPCs/gateways block Tor.
- Multiple endpoints, retry/backoff.
- Large uploads need resume.
- Arweave upload through Tor must be demonstrated before onboarding.

## 13. Updates and distribution

The public implementation repository is `mottosoup/motto-desktop`. The contract, protocol, PWA, desktop, and agent sources are public.

V1 auto-update:

1. Native app checks the latest GitHub release through the selected connection mode:
   `GET https://api.github.com/repos/mottosoup/motto-desktop/releases/latest`
2. The release contains a signed update manifest, for example `update.json` plus `update.sig`, or a manifest with an embedded Ed25519 signature.
3. The app verifies the manifest signature with the release public key compiled into the client.
4. The manifest contains:
   - schema version,
   - release channel,
   - version,
   - minimum supported version,
   - platform and architecture,
   - asset URL,
   - SHA-256,
   - asset size,
   - release notes.
5. The app enforces monotonic versioning and refuses downgrades.
6. The user is shown the new version, notes, and size.
7. The user approves the download.
8. The app downloads the asset through the selected connection mode, verifies size and SHA-256, then asks the user to install.
9. Installation is never silent.

Platform handling:

- Windows: signed NSIS installer; user runs it.
- Linux: AppImage replacement or `.deb` handoff; user confirms.
- macOS: signed and notarized app; user confirms; if signing is unavailable, manual download only.

Security requirements:

- GitHub TLS is not sufficient. The update manifest and asset hashes must be signed.
- A compromised GitHub account cannot ship code without the offline release key.
- The release key is separate from the GitHub account and stored offline.
- The app pins the release public key; key rotation requires a signed transition release.
- No embedded GitHub token.
- No silent direct fallback when anonymous mode is on. If Tor or GitHub is unavailable, show manual download instructions.
- GitHub API rate limits and Tor blocks are expected; cache the last check and retry later.
- Asset downloads may redirect to GitHub’s object host; in anonymous mode all URLs must remain Tor-routed.

Manual fallback:

- Release page link,
- checksums and signature,
- instructions to verify before install.

GitHub is a distribution endpoint, not a trust anchor. There is no Motto update server.

## 14. Privacy claims

PWA:

> “The Reader PWA uses ordinary HTTPS. Your IP is visible to Sei RPC, Arweave gateways, and your wallet provider. It is not a privacy client.”

Native:

> “By default, the native app routes Sei, Arweave, and update traffic through Tor in anonymous mode and signs locally with an encrypted wallet. Anonymous mode can be turned off in the sidebar, which connects directly and exposes your IP. Motto does not hide your wallet address, purchases, amounts, timing, or on-chain links. Your ISP can see Tor usage and may attempt timing correlation. The PWA uses ordinary HTTPS and WalletConnect.”

Never claim anonymity.

## 15. Failure handling

| Failure | Behavior |
|---|---|
| Sei RPC unavailable | Retry another RPC |
| Arweave gateway unavailable | Retry another gateway |
| Publisher offline | Normal; agents release |
| Agent offline | Another authorized agent |
| All agents offline | Refund after 7 days |
| Wrong key | Detect client-side; no on-chain recourse |
| Wrong ciphertext | Hash mismatch; reject |
| Stale release after re-purchase | Rejected by buyer-key binding |
| Buyer lost HPKE key | Rewrap if wallet controlled and agent online |
| Restored wallet | Enumerate entitlements; rewrap or backed-up keys |
| Tor unavailable | Fail closed in anonymous mode |
| Free chapter | No agent, no purchase |
| Publisher receiver reverts | Release reverts; buyer refunds |
| Agent full | Decline application/offer |

## 16. Economics

- Publisher sets price.
- 95% publisher, 5% fulfilling agent.
- No treasury.
- Publisher pays Arweave upload and publish gas.
- Agent pays application gas and release gas.
- Applying costs only normal Sei gas; no protocol application fee.
- More selected agents add negligible Sei/Arweave cost.
- Agent breakeven: `price * 0.05 > gas + operating cost`.
- Publisher app targets 5 agents by default, up to 5.
- Publisher can self-agent via public-agent toggle.

## 17. Security and audit

- Independent smart contract audit before mainnet.
- Scope: escrow, 95/5, release authorization, refund/re-purchase, rewrap, low-order keys, stale release, no admin.
- Invariant tests.
- `nonReentrant` on purchase/release/refund/fulfillRewrap.
- Checks-effects-interactions.
- No delegatecall/upgrade/self-destruct.
- Manifest signature verification.
- Arweave hash verification.
- HPKE vectors across clients.
- Signed update manifest, pinned release key, monotonic version, asset SHA-256, user-approved install.
- Tor leak tests, including update checks and asset downloads.
- No secret logging.

## 18. Performance

- Chapter size 1–4 MiB.
- Observed Tor download roughly 108 KiB/s in one test; 4 MiB may take ~38s.
- Target release p95 under 60s with warm agent.
- Multiple RPCs/gateways.
- Local cache.
- No P2P fallback.

## 19. Rollout

1. Contract specification and invariants.
2. Testnet contracts, no admin/upgrade.
3. Publisher app: encrypt/free publish, offers, grants, manifest.
4. PWA reader: WalletConnect, purchase, free read, library.
5. Agent app: public-agent toggle, apply, release.
6. Testnet E2E: publisher offline, free chapter, paid chapter.
7. Contract audit.
8. Signed public release and auto-update E2E from GitHub Releases through Tor.
9. Mainnet.
10. Invite-only onboarding.

## 20. Acceptance gates

- Free chapter readable without wallet or agent.
- Paid chapter purchasable and readable with publisher offline.
- 95/5 exact, including non-divisible prices.
- No admin/upgrade/pause/treasury.
- `chapterId` on-chain verified.
- `manifestTxId` fetch/verify.
- `getPublisherChapters` enumerates.
- Pending purchase duplicate reverts.
- Refund once; refunded buyer can re-purchase.
- Released purchase cannot refund.
- Stale release rejected.
- Rewrap works.
- Low-order buyer key rejected.
- Agent application costs only gas; no protocol fee.
- Selection targets 5 agents by default, with a documented fallback when fewer accept.
- Public-agent toggle works.
- Free chapter no purchase path.
- PWA no Tor; native defaults to Tor with an explicit direct-mode toggle.
- Tor-compatible Arweave upload tested.
- Auto-update checks and downloads follow the selected connection mode; signed manifest, asset hash, rollback protection, and user approval pass.
- No silent direct update fallback in anonymous mode; manual release page works.
- No Seed & Earn/reader agent/Iroh/native mobile/discovery.
- Website untouched.

## 21. Open risks

1. Wrong key/no on-chain recourse; trusted agents.
2. Agent liveness/refund delay.
3. Gateway/RPC chokepoints.
4. Tor blocking, including WalletConnect relay or RPC/gateway Tor exit blocks.
5. Wallet-provider IP leaks in the PWA; qualified native privacy claim.
6. Auto-update trust and availability; GitHub/Tor blocking, release-key compromise, or update failure leaves stale clients.
7. No-wallet users cannot buy.
8. New-agent cold start; probation only.
9. Arweave permanence and free-content abuse.
10. No discovery; invite-only growth.
11. Open-offer spam; gas only, no bond.
12. Public-agent self-dealing and sybil; trust system later.

## 22. Out of scope

- Stores/tenants/teams/roles.
- Discovery/feed/featured.
- Reader agents/Seed & Earn.
- Iroh/P2P/onion/bridge in V1.
- Native mobile.
- Comments/chat/community.
- Platform agents/index/relay.
- App-managed wallets.
- Batch purchase.
- Free chapter moderation.

## 23. Legal and repository

- Contract audit is required before mainnet.
- Legal/abuse contact is a monitored project mailbox, not moderation.
- Public project repo: `mottosoup/motto-desktop`.
- The public repo currently contains `README.md` and `DISCLAIMER.md`; signed release assets will be published there.
- Disclaimer is not legal advice; counsel review required before public release.
- Website `mottosoup` is not changed.
