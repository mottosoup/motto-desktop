// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract MottoMarket is ReentrancyGuard {
    uint256 public constant REFUND_DELAY = 7 days;
    uint256 public constant AGENT_BPS = 500;
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MAX_AGENTS = 10;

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

    struct Offer {
        address publisher;
        bytes32 chapterId;
        uint256 price;
        uint8 slots;
        uint64 expiresAt;
        bool exists;
    }

    struct Application {
        bytes32 descriptorHash;
        bytes32 descriptorTxId;
        uint16 capacityUnits;
    }

    mapping(bytes32 => Chapter) internal chapters;
    mapping(bytes32 => mapping(address => Purchase)) internal purchases;
    mapping(bytes32 => mapping(address => bool)) public authorizedAgent;
    mapping(bytes32 => mapping(address => bool)) public entitlement;
    mapping(address => bytes32[]) internal publisherChapters;
    mapping(bytes32 => Offer) public offers;
    mapping(bytes32 => mapping(address => Application)) public applications;

    event ChapterPublished(
        bytes32 indexed chapterId,
        address indexed publisher,
        uint64 chapterIndex,
        bool free,
        bytes32 manifestTxId,
        bytes32 manifestHash,
        uint256 price
    );
    event Purchased(bytes32 indexed chapterId, address indexed buyer, bytes buyerHpkePublicKey, uint256 amount);
    event KeyReleased(
        bytes32 indexed chapterId,
        address indexed buyer,
        address indexed agent,
        bytes32 buyerHpkePublicKeyHash,
        bytes wrappedKey,
        bytes32 wrappedKeyHash
    );
    event Refunded(bytes32 indexed chapterId, address indexed buyer, uint256 amount);
    event RewrapRequested(bytes32 indexed chapterId, address indexed buyer, bytes newBuyerHpkePublicKey);
    event Rewrapped(
        bytes32 indexed chapterId,
        address indexed buyer,
        address indexed agent,
        bytes32 newBuyerHpkePublicKeyHash,
        bytes wrappedKey
    );
    event AgentOfferOpened(
        bytes32 indexed offerId,
        address indexed publisher,
        bytes32 indexed chapterId,
        uint256 price,
        uint8 slots,
        uint64 expiresAt
    );
    event AgentApplied(
        bytes32 indexed offerId,
        address indexed agent,
        bytes32 agentDescriptorHash,
        bytes32 agentDescriptorTxId,
        uint16 capacityUnits
    );
    event AgentApplicationWithdrawn(bytes32 indexed offerId, address indexed agent);

    function computeChapterId(address publisher, bytes32 contentHash, uint64 chapterIndex)
        public
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(uint256(block.chainid), address(this), publisher, contentHash, chapterIndex));
    }

    function publishPaidChapter(
        bytes32 chapterId,
        uint64 chapterIndex,
        bytes32 manifestTxId,
        bytes32 manifestHash,
        bytes32 contentHash,
        bytes32 plaintextHash,
        uint256 price,
        address[] calldata agents
    ) external {
        require(chapterId == computeChapterId(msg.sender, contentHash, chapterIndex), "chapter id");
        require(!chapters[chapterId].exists, "chapter exists");
        require(manifestTxId != bytes32(0), "manifest tx");
        require(manifestHash != bytes32(0), "manifest hash");
        require(contentHash != bytes32(0), "content hash");
        require(plaintextHash != bytes32(0), "plaintext hash");
        require(price > 0, "price");
        require(agents.length > 0 && agents.length <= MAX_AGENTS, "agents");

        Chapter storage chapter = chapters[chapterId];
        chapter.publisher = msg.sender;
        chapter.chapterIndex = chapterIndex;
        chapter.manifestTxId = manifestTxId;
        chapter.manifestHash = manifestHash;
        chapter.contentHash = contentHash;
        chapter.plaintextHash = plaintextHash;
        chapter.price = price;
        chapter.publishedAt = uint64(block.timestamp);
        chapter.exists = true;

        for (uint256 i = 0; i < agents.length; i++) {
            address agent = agents[i];
            require(agent != address(0), "agent zero");
            require(!authorizedAgent[chapterId][agent], "agent duplicate");
            authorizedAgent[chapterId][agent] = true;
            chapter.agents.push(agent);
        }

        publisherChapters[msg.sender].push(chapterId);
        emit ChapterPublished(chapterId, msg.sender, chapterIndex, false, manifestTxId, manifestHash, price);
    }

    function publishFreeChapter(
        bytes32 chapterId,
        uint64 chapterIndex,
        bytes32 manifestTxId,
        bytes32 manifestHash,
        bytes32 contentHash
    ) external {
        require(chapterId == computeChapterId(msg.sender, contentHash, chapterIndex), "chapter id");
        require(!chapters[chapterId].exists, "chapter exists");
        require(manifestTxId != bytes32(0), "manifest tx");
        require(manifestHash != bytes32(0), "manifest hash");
        require(contentHash != bytes32(0), "content hash");

        Chapter storage chapter = chapters[chapterId];
        chapter.publisher = msg.sender;
        chapter.chapterIndex = chapterIndex;
        chapter.manifestTxId = manifestTxId;
        chapter.manifestHash = manifestHash;
        chapter.contentHash = contentHash;
        chapter.price = 0;
        chapter.publishedAt = uint64(block.timestamp);
        chapter.free = true;
        chapter.exists = true;

        publisherChapters[msg.sender].push(chapterId);
        emit ChapterPublished(chapterId, msg.sender, chapterIndex, true, manifestTxId, manifestHash, 0);
    }

    function purchase(bytes32 chapterId, bytes calldata buyerHpkePublicKey) external payable nonReentrant {
        Chapter storage chapter = chapters[chapterId];
        require(chapter.exists, "chapter missing");
        require(!chapter.free, "chapter free");
        require(msg.value == chapter.price, "price");
        require(!entitlement[chapterId][msg.sender], "entitled");
        _requireBuyerKey(buyerHpkePublicKey);

        Purchase storage record = purchases[chapterId][msg.sender];
        if (record.exists) {
            require(!record.released, "released");
            require(record.refunded, "pending");
            delete purchases[chapterId][msg.sender];
            record = purchases[chapterId][msg.sender];
        }

        record.buyer = msg.sender;
        record.chapterId = chapterId;
        record.amount = msg.value;
        record.buyerHpkePublicKey = buyerHpkePublicKey;
        record.purchasedAt = uint64(block.timestamp);
        record.exists = true;

        emit Purchased(chapterId, msg.sender, buyerHpkePublicKey, msg.value);
    }

    function releaseKey(bytes32 chapterId, address buyer, bytes calldata buyerHpkePublicKey, bytes calldata wrappedKey)
        external
        nonReentrant
    {
        require(authorizedAgent[chapterId][msg.sender], "agent");
        Purchase storage record = purchases[chapterId][buyer];
        require(record.exists, "purchase missing");
        require(!record.released && !record.refunded, "settled");
        _requireBuyerKey(buyerHpkePublicKey);
        require(keccak256(record.buyerHpkePublicKey) == keccak256(buyerHpkePublicKey), "buyer key");
        require(wrappedKey.length > 0 && wrappedKey.length <= 256, "wrapped key");

        record.released = true;
        entitlement[chapterId][buyer] = true;
        record.wrappedKey = wrappedKey;

        uint256 agentAmount = (record.amount * AGENT_BPS) / BPS_DENOMINATOR;
        uint256 publisherAmount = record.amount - agentAmount;
        address publisher = chapters[chapterId].publisher;

        _send(msg.sender, agentAmount);
        _send(publisher, publisherAmount);

        emit KeyReleased(chapterId, buyer, msg.sender, keccak256(buyerHpkePublicKey), wrappedKey, keccak256(wrappedKey));
    }

    function refund(bytes32 chapterId, address buyer) external nonReentrant {
        require(msg.sender == buyer, "buyer");
        Purchase storage record = purchases[chapterId][buyer];
        require(record.exists, "purchase missing");
        require(!record.released && !record.refunded, "settled");
        require(block.timestamp >= uint256(record.purchasedAt) + REFUND_DELAY, "delay");

        record.refunded = true;
        uint256 amount = record.amount;
        _send(buyer, amount);

        emit Refunded(chapterId, buyer, amount);
    }

    function requestRewrap(bytes32 chapterId, bytes calldata newBuyerHpkePublicKey) external nonReentrant {
        require(msg.sender == purchases[chapterId][msg.sender].buyer, "buyer");
        Purchase storage record = purchases[chapterId][msg.sender];
        require(record.exists && record.released, "not released");
        require(!record.refunded, "refunded");
        _requireBuyerKey(newBuyerHpkePublicKey);

        record.pendingRewrapKey = newBuyerHpkePublicKey;
        record.rewrapPending = true;

        emit RewrapRequested(chapterId, msg.sender, newBuyerHpkePublicKey);
    }

    function fulfillRewrap(
        bytes32 chapterId,
        address buyer,
        bytes calldata newBuyerHpkePublicKey,
        bytes calldata wrappedKey
    ) external nonReentrant {
        require(authorizedAgent[chapterId][msg.sender], "agent");
        Purchase storage record = purchases[chapterId][buyer];
        require(record.exists && record.released, "not released");
        require(!record.refunded, "refunded");
        require(record.rewrapPending, "no rewrap");
        _requireBuyerKey(newBuyerHpkePublicKey);
        require(keccak256(newBuyerHpkePublicKey) == keccak256(record.pendingRewrapKey), "pending key");
        require(wrappedKey.length > 0 && wrappedKey.length <= 256, "wrapped key");

        record.buyerHpkePublicKey = newBuyerHpkePublicKey;
        record.wrappedKey = wrappedKey;
        delete record.pendingRewrapKey;
        record.rewrapPending = false;

        emit Rewrapped(chapterId, buyer, msg.sender, keccak256(newBuyerHpkePublicKey), wrappedKey);
    }

    function openAgentOffer(bytes32 offerId, bytes32 chapterId, uint256 price, uint8 slots, uint64 expiresAt) external {
        require(!offers[offerId].exists, "offer exists");
        require(chapterId != bytes32(0), "chapter id");
        require(price > 0, "price");
        require(slots > 0 && slots <= MAX_AGENTS, "slots");
        require(expiresAt > block.timestamp, "expiry");

        offers[offerId] = Offer({
            publisher: msg.sender, chapterId: chapterId, price: price, slots: slots, expiresAt: expiresAt, exists: true
        });

        emit AgentOfferOpened(offerId, msg.sender, chapterId, price, slots, expiresAt);
    }

    function applyForAgentOffer(
        bytes32 offerId,
        bytes32 agentDescriptorHash,
        bytes32 agentDescriptorTxId,
        uint16 capacityUnits
    ) external {
        Offer storage offer = offers[offerId];
        require(offer.exists, "offer missing");
        require(block.timestamp < offer.expiresAt, "expired");
        require(applications[offerId][msg.sender].descriptorHash == bytes32(0), "applied");
        require(agentDescriptorHash != bytes32(0), "descriptor");
        require(agentDescriptorTxId != bytes32(0), "descriptor tx");
        require(capacityUnits > 0, "capacity");

        applications[offerId][msg.sender] = Application({
            descriptorHash: agentDescriptorHash, descriptorTxId: agentDescriptorTxId, capacityUnits: capacityUnits
        });
        emit AgentApplied(offerId, msg.sender, agentDescriptorHash, agentDescriptorTxId, capacityUnits);
    }

    function withdrawAgentApplication(bytes32 offerId) external {
        Offer storage offer = offers[offerId];
        require(offer.exists, "offer missing");
        require(block.timestamp < offer.expiresAt, "expired");
        require(!chapters[offer.chapterId].exists, "published");
        require(applications[offerId][msg.sender].descriptorHash != bytes32(0), "no application");

        delete applications[offerId][msg.sender];
        emit AgentApplicationWithdrawn(offerId, msg.sender);
    }

    function getChapter(bytes32 chapterId) external view returns (Chapter memory) {
        return chapters[chapterId];
    }

    function getPurchase(bytes32 chapterId, address buyer) external view returns (Purchase memory) {
        return purchases[chapterId][buyer];
    }

    function getPublisherChapters(address publisher) external view returns (bytes32[] memory) {
        return publisherChapters[publisher];
    }

    function _requireBuyerKey(bytes calldata key) internal pure {
        require(key.length == 32, "buyer key length");
        bytes32 value = bytes32(key);
        require(value != bytes32(0), "buyer key zero");
        require(!isLowOrder(value), "buyer key low order");
    }

    function isLowOrder(bytes32 value) public pure returns (bool) {
        bytes32[7] memory blocked = [
            bytes32(0x0000000000000000000000000000000000000000000000000000000000000000),
            bytes32(0x0100000000000000000000000000000000000000000000000000000000000000),
            bytes32(0xe0eb7a7c3b41b8ae1656e3faf19fc46ada098deb9c32b1fd866205165f49b800),
            bytes32(0x5f9c95bca3508c24b1d0b1559c83ef5b04445cc4581c8e86d8224eddd09f1157),
            bytes32(0xecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f),
            bytes32(0xedffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f),
            bytes32(0xeeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f)
        ];
        uint256 high = uint256(value) >> 8;
        uint8 last = uint8(uint256(value) & 0xff) & 0x7f;
        for (uint256 i = 0; i < blocked.length; i++) {
            if (high == (uint256(blocked[i]) >> 8) && last == (uint8(uint256(blocked[i]) & 0xff) & 0x7f)) {
                return true;
            }
        }
        return false;
    }

    function _send(address target, uint256 amount) internal {
        (bool ok,) = payable(target).call{value: amount}("");
        require(ok, "send");
    }
}
