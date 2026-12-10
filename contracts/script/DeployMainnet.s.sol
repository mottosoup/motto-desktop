// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {Script} from "forge-std/Script.sol";
import {MottoMarket} from "../src/MottoMarket.sol";

contract DeployMainnet is Script {
    function run() external returns (MottoMarket market) {
        require(vm.envBool("MOTTO_AUDIT_APPROVED"), "audit approval missing");
        require(block.chainid == 1329, "not Sei mainnet");
        vm.startBroadcast();
        market = new MottoMarket();
        vm.stopBroadcast();
    }
}
