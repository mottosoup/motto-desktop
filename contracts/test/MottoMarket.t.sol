// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {MottoMarket} from "../src/MottoMarket.sol";

contract MottoMarketTest is Test {
    MottoMarket internal market;
    address internal publisher;
    address internal agentA;
    address internal agentB;
    address internal buyer;

    bytes32 internal constant CONTENT_HASH = keccak256("ciphertext");
    bytes32 internal constant PLAINTEXT_HASH = keccak256("plaintext");
    bytes32 internal constant MANIFEST_HASH = keccak256("manifest");
    bytes32 internal constant MANIFEST_TX = bytes32(uint256(0x1234));

    function setUp() public {
        market = new MottoMarket();
        publisher = makeAddr("publisher");
        agentA = makeAddr("agentA");
        agentB = makeAddr("agentB");
        buyer = makeAddr("buyer");
        vm.deal(buyer, 100 ether);
        vm.deal(address(this), 100 ether);
    }

    function _key(uint8 value) internal pure returns (bytes memory key) {
        key = new bytes(32);
        key[31] = bytes1(value);
    }

    function _publishPaid(uint64 index, uint256 price) internal returns (bytes32 chapterId) {
        address[] memory agents = new address[](2);
        agents[0] = agentA;
        agents[1] = agentB;
        chapterId = market.computeChapterId(publisher, CONTENT_HASH, index);
        vm.prank(publisher);
        market.publishPaidChapter(
            chapterId, index, MANIFEST_TX, MANIFEST_HASH, CONTENT_HASH, PLAINTEXT_HASH, price, agents
        );
    }

    function _publishFree(uint64 index) internal returns (bytes32 chapterId) {
        chapterId = market.computeChapterId(publisher, CONTENT_HASH, index);
        vm.prank(publisher);
        market.publishFreeChapter(chapterId, index, MANIFEST_TX, MANIFEST_HASH, CONTENT_HASH);
    }

    function testPublishPaidStoresChapterAndAgents() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        MottoMarket.Chapter memory chapter = market.getChapter(chapterId);

        assertTrue(chapter.exists);
        assertFalse(chapter.free);
        assertEq(chapter.publisher, publisher);
        assertEq(chapter.price, 1 ether);
        assertEq(chapter.agents.length, 2);
        assertTrue(market.authorizedAgent(chapterId, agentA));
        assertTrue(market.authorizedAgent(chapterId, agentB));
        assertEq(market.getPublisherChapters(publisher).length, 1);
    }

    function testPublishRejectsWrongChapterId() public {
        address[] memory agents = new address[](1);
        agents[0] = agentA;
        vm.prank(publisher);
        vm.expectRevert("chapter id");
        market.publishPaidChapter(
            bytes32(uint256(1)), 1, MANIFEST_TX, MANIFEST_HASH, CONTENT_HASH, PLAINTEXT_HASH, 1 ether, agents
        );
    }

    function testPublishRejectsTooManyAgents() public {
        address[] memory agents = new address[](11);
        for (uint256 i = 0; i < agents.length; i++) {
            agents[i] = address(uint160(i + 1));
        }
        bytes32 chapterId = market.computeChapterId(publisher, CONTENT_HASH, 1);
        vm.prank(publisher);
        vm.expectRevert("agents");
        market.publishPaidChapter(
            chapterId, 1, MANIFEST_TX, MANIFEST_HASH, CONTENT_HASH, PLAINTEXT_HASH, 1 ether, agents
        );
    }

    function testPurchaseAndReleaseSplitsExactly() public {
        bytes32 chapterId = _publishPaid(1, 101);
        bytes memory buyerKey = _key(1);
        bytes memory wrappedKey = hex"aabb";

        vm.prank(buyer);
        market.purchase{value: 101}(chapterId, buyerKey);

        assertTrue(market.getPurchase(chapterId, buyer).exists);
        assertEq(market.getPurchase(chapterId, buyer).amount, 101);
        assertFalse(market.entitlement(chapterId, buyer));

        uint256 agentBefore = agentA.balance;
        uint256 publisherBefore = publisher.balance;

        vm.prank(agentA);
        market.releaseKey(chapterId, buyer, buyerKey, wrappedKey);

        assertEq(agentA.balance - agentBefore, 5);
        assertEq(publisher.balance - publisherBefore, 96);
        assertTrue(market.entitlement(chapterId, buyer));
        assertTrue(market.getPurchase(chapterId, buyer).released);
        assertEq(market.getPurchase(chapterId, buyer).wrappedKey, wrappedKey);
    }

    function testOnlyAuthorizedAgentCanRelease() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes memory buyerKey = _key(1);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, buyerKey);

        vm.prank(makeAddr("outsider"));
        vm.expectRevert("agent");
        market.releaseKey(chapterId, buyer, buyerKey, hex"aa");
    }

    function testReleaseRejectsWrongBuyerKey() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes memory buyerKey = _key(1);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, buyerKey);

        vm.prank(agentA);
        vm.expectRevert("buyer key");
        market.releaseKey(chapterId, buyer, _key(2), hex"aa");
    }

    function testReleaseStoresEntitlementAndWrappedKey() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes memory buyerKey = _key(1);
        bytes memory wrappedKey = hex"010203";
        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, buyerKey);
        vm.prank(agentA);
        market.releaseKey(chapterId, buyer, buyerKey, wrappedKey);
        MottoMarket.Purchase memory purchase = market.getPurchase(chapterId, buyer);
        assertTrue(purchase.released);
        assertTrue(purchase.exists);
        assertEq(purchase.wrappedKey, wrappedKey);
    }

    function testRefundAfterDelayThenRepurchaseWithFreshKey() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes memory buyerKey = _key(1);
        bytes memory freshKey = _key(2);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, buyerKey);

        vm.prank(buyer);
        vm.expectRevert("delay");
        market.refund(chapterId, buyer);

        vm.warp(block.timestamp + 7 days);
        vm.prank(buyer);
        market.refund(chapterId, buyer);
        assertTrue(market.getPurchase(chapterId, buyer).refunded);

        vm.prank(buyer);
        vm.expectRevert("settled");
        market.refund(chapterId, buyer);

        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, freshKey);
        assertEq(market.getPurchase(chapterId, buyer).buyerHpkePublicKey, freshKey);

        vm.prank(agentA);
        vm.expectRevert("buyer key");
        market.releaseKey(chapterId, buyer, buyerKey, hex"aa");

        vm.prank(agentA);
        market.releaseKey(chapterId, buyer, freshKey, hex"aa");
        assertTrue(market.entitlement(chapterId, buyer));
    }

    function testPendingPurchaseCannotBeDuplicated() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes memory buyerKey = _key(1);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, buyerKey);

        vm.prank(buyer);
        vm.expectRevert("pending");
        market.purchase{value: 1 ether}(chapterId, _key(2));
    }

    function testFreeChapterCannotBePurchased() public {
        bytes32 chapterId = _publishFree(1);
        vm.prank(buyer);
        vm.expectRevert("chapter free");
        market.purchase{value: 0}(chapterId, _key(1));
    }

    function testFreeChapterHasNoAgents() public {
        bytes32 chapterId = _publishFree(1);
        MottoMarket.Chapter memory chapter = market.getChapter(chapterId);
        assertTrue(chapter.free);
        assertEq(chapter.price, 0);
        assertEq(chapter.agents.length, 0);
    }

    function testZeroBuyerKeyRejected() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        vm.prank(buyer);
        vm.expectRevert("buyer key zero");
        market.purchase{value: 1 ether}(chapterId, new bytes(32));
    }

    function testLowOrderBuyerKeyRejected() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes32 lowOrder = 0xecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f;
        assertTrue(market.isLowOrder(lowOrder));
        vm.prank(buyer);
        vm.expectRevert("buyer key low order");
        market.purchase{value: 1 ether}(chapterId, abi.encodePacked(lowOrder));
    }

    function testLowOrderHighBitRejected() public {
        bytes32 nonCanonical = 0xecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff;
        assertTrue(market.isLowOrder(nonCanonical));
    }

    function testNormalBuyerKeyNotLowOrder() public {
        assertFalse(market.isLowOrder(bytes32(uint256(2))));
    }

    function testRewrapReplacesKeyAndWrappedKey() public {
        bytes32 chapterId = _publishPaid(1, 1 ether);
        bytes memory buyerKey = _key(1);
        bytes memory newKey = _key(2);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(chapterId, buyerKey);
        vm.prank(agentA);
        market.releaseKey(chapterId, buyer, buyerKey, hex"aa");

        vm.prank(buyer);
        market.requestRewrap(chapterId, newKey);
        assertTrue(market.getPurchase(chapterId, buyer).rewrapPending);

        vm.prank(agentA);
        market.fulfillRewrap(chapterId, buyer, newKey, hex"bb");

        MottoMarket.Purchase memory purchase = market.getPurchase(chapterId, buyer);
        assertEq(purchase.buyerHpkePublicKey, newKey);
        assertEq(purchase.wrappedKey, hex"bb");
        assertFalse(purchase.rewrapPending);
    }

    function testTakeOfferApplyWithdraw() public {
        bytes32 offerId = keccak256("offer");
        vm.prank(publisher);
        market.openAgentOffer(offerId, keccak256("chapter"), 1 ether, 5, uint64(block.timestamp + 1 days));

        vm.prank(agentA);
        market.applyForAgentOffer(offerId, keccak256("descriptor"), keccak256("descriptor-tx"), 3);
        (bytes32 descriptorHash,,) = market.applications(offerId, agentA);
        assertEq(descriptorHash, keccak256("descriptor"));

        vm.prank(agentA);
        market.withdrawAgentApplication(offerId);
        (bytes32 withdrawnHash,,) = market.applications(offerId, agentA);
        assertEq(withdrawnHash, bytes32(0));
    }

    function testApplyRequiresDescriptorTransaction() public {
        bytes32 offerId = keccak256("offer");
        vm.prank(publisher);
        market.openAgentOffer(offerId, keccak256("chapter"), 1 ether, 5, uint64(block.timestamp + 1 days));

        vm.prank(agentA);
        vm.expectRevert("descriptor tx");
        market.applyForAgentOffer(offerId, keccak256("descriptor"), bytes32(0), 3);
    }

    function testCannotWithdrawAfterChapterPublished() public {
        bytes32 offerId = keccak256("offer");
        bytes32 chapterId = _publishPaid(1, 1 ether);
        vm.prank(publisher);
        market.openAgentOffer(offerId, chapterId, 1 ether, 5, uint64(block.timestamp + 1 days));
        vm.prank(agentA);
        market.applyForAgentOffer(offerId, keccak256("descriptor"), keccak256("descriptor-tx"), 3);

        vm.prank(agentA);
        vm.expectRevert("published");
        market.withdrawAgentApplication(offerId);
    }

    function testGetPurchaseMissingReturnsEmpty() public view {
        MottoMarket.Purchase memory purchase = market.getPurchase(keccak256("missing"), buyer);
        assertFalse(purchase.exists);
    }
}
