# Contract audit preparation

Mainnet deployment is blocked until an independent audit is complete.

## Scope

`contracts/src/MottoMarket.sol` is the complete on-chain V1 surface:

- immutable, no owner, proxy, pause, upgrade, fee switch, or treasury
- paid and free chapter publishing
- escrow purchases
- agent key release and rewrap
- refunds
- open offers and applications
- fixed 5% agent share
- low-order X25519 rejection

## Invariants

- `address(market).balance` equals pending purchase escrow
- every released purchase has an entitlement
- settled value equals released + refunded + pending
- chapter identifiers bind chain, contract, publisher, content hash, and index

## Required checks

- `forge fmt --check`
- `forge test`
- full local publish-purchase-release flow
- independent review of payment splitting, reentrancy, timestamp rules, refunds, rewrap authorization, application descriptor binding, and low-order key handling
- no mainnet deployment until findings are remediated and re-tested

## Out of scope for the contract audit

- Arweave permanence and availability
- external wallet provider privacy
- Tor behavior
- agent service operation
- content rights and legality
