// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "forge-std/Script.sol";
import "forge-std/console2.sol";

import {UniswapV3Factory} from "../src/v3-core/UniswapV3Factory.sol";
import {UniswapV3Pool} from "../src/v3-core/UniswapV3Pool.sol";
import {SwapRouter} from "../src/v3-periphery/SwapRouter.sol";
import {NonfungiblePositionManager} from "../src/v3-periphery/NonfungiblePositionManager.sol";
import {NonfungibleTokenPositionDescriptor} from "../src/v3-periphery/NonfungibleTokenPositionDescriptor.sol";
import {QuoterV2} from "../src/v3-periphery/lens/QuoterV2.sol";
import {WQMS} from "../src/tokens/WQMS.sol";

/// @title DeployQmsV3
/// @notice Standard EVM deployment script for official Uniswap v3 (Solidity 0.8)
///         core & periphery contracts on QMS Network Testnet 2 (Chain ID 19480).
/// @dev Do NOT commit private keys. Run only when ready:
///      forge script script/DeployQmsV3.s.sol --rpc-url qms_testnet --broadcast
contract DeployQmsV3 is Script {
    function run() external {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address existingWqms = vm.envOr("WQMS_ADDRESS", address(0));

        vm.startBroadcast(deployerKey);

        address wqmsAddr = existingWqms;
        if (wqmsAddr == address(0)) {
            WQMS wqms = new WQMS();
            wqmsAddr = address(wqms);
        }

        UniswapV3Factory factory = new UniswapV3Factory();

        // Native currency label encoded as right-padded bytes32 ("QMS")
        bytes32 nativeCurrencyLabel = bytes32("QMS");
        NonfungibleTokenPositionDescriptor descriptor =
            new NonfungibleTokenPositionDescriptor(wqmsAddr, nativeCurrencyLabel);

        NonfungiblePositionManager positionManager =
            new NonfungiblePositionManager(address(factory), wqmsAddr, address(descriptor));

        SwapRouter swapRouter = new SwapRouter(address(factory), wqmsAddr);
        QuoterV2 quoterV2 = new QuoterV2(address(factory), wqmsAddr);

        vm.stopBroadcast();

        bytes32 poolInitCodeHash = keccak256(type(UniswapV3Pool).creationCode);

        console2.log("=== QMS Network Testnet 2 (19480) Uniswap V3 (0.8) Deployment ===");
        console2.log("wqms:", wqmsAddr);
        console2.log("factory:", address(factory));
        console2.log("positionDescriptor:", address(descriptor));
        console2.log("positionManager:", address(positionManager));
        console2.log("swapRouter:", address(swapRouter));
        console2.log("quoterV2:", address(quoterV2));
        console2.logBytes32(poolInitCodeHash);
        console2.log("Paste the above addresses into interface/src/config/qmsContracts.ts");
    }
}
