// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {MottoMarket} from "../src/MottoMarket.sol";

contract MottoMarketHandler is Test {
    MottoMarket public immutable market;
    address public immutable agent;
    address[] public actors;
    bytes32[] public chapterIds;

    mapping(bytes32 => mapping(address => uint256)) public pendingAmount;
    mapping(bytes32 => mapping(address => bytes32)) public buyerKeys;
    uint256 public pendingTotal;
    uint256 public purchasedTotal;
    uint256 public releasedTotal;
    uint256 public refundedTotal;
    uint256 private nonce;

    constructor(MottoMarket market_, address agent_) {
        market = market_;
        agent = agent_;
        for (uint256 i = 0; i < 4; i++) {
            address actor = makeAddr(string(abi.encodePacked("actor", i)));
            actors.push(actor);
            vm.deal(actor, 1_000 ether);
        }
    }

    function publish(uint256 seed) public {
        if (chapterIds.length >= 8) return;
        uint256 index = nonce++;
        bytes32 contentHash = keccak256(abi.encode(seed, index, address(this)));
        uint64 chapterIndex = uint64(index + 1);
        bytes32 chapterId = market.computeChapterId(address(this), contentHash, chapterIndex);
        address[] memory agents = new address[](1);
        agents[0] = address(this);
        market.publishPaidChapter(
            chapterId,
            chapterIndex,
            keccak256(abi.encodePacked("manifest", index)),
            keccak256(abi.encodePacked("manifest-hash", index)),
            contentHash,
            keccak256(abi.encodePacked("plaintext", index)),
            1 ether,
            agents
        );
        chapterIds.push(chapterId);
    }

    function purchase(uint256 actorSeed, uint256 chapterSeed) public {
        if (chapterIds.length == 0) return;
        address actor = actors[actorSeed % actors.length];
        bytes32 chapterId = chapterIds[chapterSeed % chapterIds.length];
        if (market.getChapter(chapterId).exists == false) return;
        if (market.getPurchase(chapterId, actor).exists) return;
        bytes32 buyerKey = bytes32(uint256(2));
        vm.prank(actor);
        market.purchase{value: 1 ether}(chapterId, abi.encodePacked(buyerKey));
        pendingAmount[chapterId][actor] = 1 ether;
        pendingTotal += 1 ether;
        purchasedTotal += 1 ether;
        buyerKeys[chapterId][actor] = buyerKey;
    }

    function release(uint256 actorSeed, uint256 chapterSeed) public {
        if (chapterIds.length == 0) return;
        address actor = actors[actorSeed % actors.length];
        bytes32 chapterId = chapterIds[chapterSeed % chapterIds.length];
        uint256 amount = pendingAmount[chapterId][actor];
        if (amount == 0) return;
        bytes32 buyerKey = buyerKeys[chapterId][actor];
        bytes memory wrapped = abi.encodePacked(bytes32(uint256(9)));
        market.releaseKey(chapterId, actor, abi.encodePacked(buyerKey), wrapped);
        pendingAmount[chapterId][actor] = 0;
        pendingTotal -= amount;
        releasedTotal += amount;
    }

    function refund(uint256 actorSeed, uint256 chapterSeed) public {
        if (chapterIds.length == 0) return;
        address actor = actors[actorSeed % actors.length];
        bytes32 chapterId = chapterIds[chapterSeed % chapterIds.length];
        uint256 amount = pendingAmount[chapterId][actor];
        if (amount == 0) return;
        MottoMarket.Purchase memory record = market.getPurchase(chapterId, actor);
        vm.warp(uint256(record.purchasedAt) + market.REFUND_DELAY());
        vm.prank(actor);
        market.refund(chapterId, actor);
        pendingAmount[chapterId][actor] = 0;
        pendingTotal -= amount;
        refundedTotal += amount;
    }

    function rewrap(uint256 actorSeed, uint256 chapterSeed) public {
        if (chapterIds.length == 0) return;
        address actor = actors[actorSeed % actors.length];
        bytes32 chapterId = chapterIds[chapterSeed % chapterIds.length];
        MottoMarket.Purchase memory record = market.getPurchase(chapterId, actor);
        if (!record.released || record.refunded) return;
        bytes32 newKey = bytes32(uint256(3));
        vm.prank(actor);
        market.requestRewrap(chapterId, abi.encodePacked(newKey));
        market.fulfillRewrap(chapterId, actor, abi.encodePacked(newKey), abi.encodePacked(bytes32(uint256(11))));
    }

    function chapterIdsLength() external view returns (uint256) {
        return chapterIds.length;
    }

    function checkEntitlements() public view {
        for (uint256 c = 0; c < chapterIds.length && c < 8; c++) {
            for (uint256 a = 0; a < actors.length; a++) {
                MottoMarket.Purchase memory record = market.getPurchase(chapterIds[c], actors[a]);
                if (record.released) {
                    require(market.entitlement(chapterIds[c], actors[a]), "released without entitlement");
                }
            }
        }
    }
}

contract MottoMarketInvariantTest is Test {
    MottoMarket internal market;
    MottoMarketHandler internal handler;

    function setUp() public {
        market = new MottoMarket();
        handler = new MottoMarketHandler(market, address(this));
        targetContract(address(handler));
    }

    function invariant_callSummary() public view {
        assertLe(handler.chapterIdsLength(), 8);
    }

    function invariant_contractBalanceEqualsPendingEscrow() public view {
        assertEq(address(market).balance, handler.pendingTotal());
    }

    function invariant_releasedPurchasesAreEntitled() public view {
        handler.checkEntitlements();
    }

    function invariant_settledValueEqualsReleasedPlusRefunded() public view {
        assertEq(handler.releasedTotal() + handler.refundedTotal() + handler.pendingTotal(), handler.purchasedTotal());
    }
}
