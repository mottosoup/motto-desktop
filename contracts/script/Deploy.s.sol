// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {Script} from "forge-std/Script.sol";
import {MottoMarket} from "../src/MottoMarket.sol";

contract Deploy is Script {
    function run() external returns (MottoMarket market) {
        vm.startBroadcast();
        market = new MottoMarket();
        vm.stopBroadcast();
    }
}
