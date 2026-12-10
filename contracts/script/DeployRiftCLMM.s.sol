// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Script.sol";
import {UniswapV3Factory} from "../src/core/UniswapV3Factory.sol";
import {SwapRouter} from "../src/periphery/SwapRouter.sol";
import {NonfungiblePositionManager} from "../src/periphery/NonfungiblePositionManager.sol";
import {NonfungibleTokenPositionDescriptor} from "../src/periphery/NonfungibleTokenPositionDescriptor.sol";
import {QuoterV2} from "../src/periphery/lens/QuoterV2.sol";
import {WSIZE} from "../src/tokens/WSIZE.sol";

/// @notice Reference deployment script for Rift CLMM core & periphery contracts on Seismic Testnet.
contract DeployRiftCLMM is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address weth9Address = vm.envOr("WETH9_ADDRESS", address(0));

        vm.startBroadcast(deployerPrivateKey);

        if (weth9Address == address(0)) {
            WSIZE wsize = new WSIZE();
            weth9Address = address(wsize);
        }

        UniswapV3Factory factory = new UniswapV3Factory();
        NonfungibleTokenPositionDescriptor descriptor =
            new NonfungibleTokenPositionDescriptor(weth9Address, bytes32("SIZE"));
        SwapRouter router = new SwapRouter(address(factory), weth9Address);
        NonfungiblePositionManager positionManager =
            new NonfungiblePositionManager(address(factory), weth9Address, address(descriptor));
        QuoterV2 quoter = new QuoterV2(address(factory), weth9Address);

        vm.stopBroadcast();

        console2.log("WSIZE (WETH9):", weth9Address);
        console2.log("UniswapV3Factory:", address(factory));
        console2.log("PositionDescriptor:", address(descriptor));
        console2.log("SwapRouter:", address(router));
        console2.log("NonfungiblePositionManager:", address(positionManager));
        console2.log("QuoterV2:", address(quoter));
    }
}
