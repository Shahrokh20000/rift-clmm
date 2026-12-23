// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "forge-std/Script.sol";
import "forge-std/console2.sol";

import {UniswapV3Factory} from "../src/v3-core/UniswapV3Factory.sol";
import {UniswapV3Pool} from "../src/v3-core/UniswapV3Pool.sol";
import {IUniswapV3Pool} from "../src/v3-core/interfaces/IUniswapV3Pool.sol";
import {FullMath} from "../src/v3-core/libraries/FullMath.sol";
import {SwapRouter} from "../src/v3-periphery/SwapRouter.sol";
import {ISwapRouter} from "../src/v3-periphery/interfaces/ISwapRouter.sol";
import {NonfungiblePositionManager} from "../src/v3-periphery/NonfungiblePositionManager.sol";
import {INonfungiblePositionManager} from "../src/v3-periphery/interfaces/INonfungiblePositionManager.sol";
import {NonfungibleTokenPositionDescriptor} from "../src/v3-periphery/NonfungibleTokenPositionDescriptor.sol";
import {QuoterV2} from "../src/v3-periphery/lens/QuoterV2.sol";
import {WQMS} from "../src/tokens/WQMS.sol";
import {MockERC20} from "../src/tokens/MockERC20.sol";

/// @title DeployQmsV3
/// @notice Deploys official Uniswap V3 (Solidity 0.8) core & periphery contracts,
///         WQMS, testnet ERC-20s, seeds 4 curated concentrated liquidity pools,
///         and executes initial on-chain swaps for live OHLCV indexing on QMS Testnet 2.
contract DeployQmsV3 is Script {
    function _sqrt(uint256 y) internal pure returns (uint256 z) {
        if (y > 3) {
            z = y;
            uint256 x = y / 2 + 1;
            while (x < z) {
                z = x;
                x = (y / x + x) / 2;
            }
        } else if (y != 0) {
            z = 1;
        }
    }

    /// @dev Computes exact Uniswap V3 sqrtPriceX96 given raw tokenA/tokenB amounts for 1 unit of pair price.
    function _computeSqrtPriceX96(
        address tokenA,
        address tokenB,
        uint256 amountA,
        uint256 amountB
    ) internal pure returns (address token0, address token1, uint160 sqrtPriceX96) {
        uint256 amt0;
        uint256 amt1;
        if (tokenA < tokenB) {
            token0 = tokenA;
            token1 = tokenB;
            amt0 = amountA;
            amt1 = amountB;
        } else {
            token0 = tokenB;
            token1 = tokenA;
            amt0 = amountB;
            amt1 = amountA;
        }
        uint256 ratioX128 = FullMath.mulDiv(amt1, uint256(1) << 128, amt0);
        sqrtPriceX96 = uint160(_sqrt(ratioX128) << 32);
    }

    function _alignTick(int24 tick, int24 spacing) internal pure returns (int24) {
        int24 compressed = tick / spacing;
        if (tick < 0 && tick % spacing != 0) compressed--;
        return compressed * spacing;
    }

    function _seedPool(
        NonfungiblePositionManager npm,
        address tokenA,
        address tokenB,
        uint24 fee,
        int24 spacing,
        int24 halfRangeTicks,
        uint256 priceAmountA,
        uint256 priceAmountB,
        uint256 depositA,
        uint256 depositB,
        address recipient
    ) internal returns (address pool, uint256 tokenId) {
        (address token0, address token1, uint160 sqrtPriceX96) =
            _computeSqrtPriceX96(tokenA, tokenB, priceAmountA, priceAmountB);

        pool = npm.createAndInitializePoolIfNecessary(token0, token1, fee, sqrtPriceX96);
        (, int24 currentTick, , , , , ) = IUniswapV3Pool(pool).slot0();
        int24 center = _alignTick(currentTick, spacing);
        int24 tickLower = center - halfRangeTicks;
        int24 tickUpper = center + halfRangeTicks;

        uint256 amount0Desired = tokenA == token0 ? depositA : depositB;
        uint256 amount1Desired = tokenA == token0 ? depositB : depositA;

        (tokenId, , , ) = npm.mint(
            INonfungiblePositionManager.MintParams({
                token0: token0,
                token1: token1,
                fee: fee,
                tickLower: tickLower,
                tickUpper: tickUpper,
                amount0Desired: amount0Desired,
                amount1Desired: amount1Desired,
                amount0Min: 0,
                amount1Min: 0,
                recipient: recipient,
                deadline: block.timestamp + 1 hours
            })
        );
    }

    function _swap(
        SwapRouter router,
        address tokenIn,
        address tokenOut,
        uint24 fee,
        uint256 amountIn,
        address recipient
    ) internal returns (uint256 amountOut) {
        amountOut = router.exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: fee,
                recipient: recipient,
                deadline: block.timestamp + 1 hours,
                amountIn: amountIn,
                amountOutMinimum: 0,
                sqrtPriceLimitX96: 0
            })
        );
    }

    function run() external {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address deployer = vm.addr(deployerKey);

        vm.startBroadcast(deployerKey);

        // 1. Deploy Core & Periphery Uniswap V3 (Solidity 0.8)
        WQMS wqms = new WQMS();
        UniswapV3Factory factory = new UniswapV3Factory();
        NonfungibleTokenPositionDescriptor descriptor =
            new NonfungibleTokenPositionDescriptor(address(wqms), bytes32("QMS"));
        NonfungiblePositionManager npm =
            new NonfungiblePositionManager(address(factory), address(wqms), address(descriptor));
        SwapRouter router = new SwapRouter(address(factory), address(wqms));
        QuoterV2 quoterV2 = new QuoterV2(address(factory), address(wqms));

        // 2. Deploy QMS Testnet ERC-20 Tokens
        MockERC20 usdc = new MockERC20("USD Coin", "USDC", 6);
        MockERC20 usdt = new MockERC20("Tether USD", "USDT", 6);
        MockERC20 weth = new MockERC20("Wrapped Ether", "WETH", 18);
        MockERC20 wbtc = new MockERC20("Wrapped Bitcoin", "WBTC", 8);

        // Mint generous testnet liquidity + trader balances
        usdc.mint(deployer, 2_000_000 * 1e6);
        usdt.mint(deployer, 1_000_000 * 1e6);
        weth.mint(deployer, 500 ether);
        wbtc.mint(deployer, 20 * 1e8);

        // Wrap 4 native QMS for WQMS/USDC pool seeding + initial swaps (leaving ~5.5 QMS for gas & tests)
        wqms.deposit{value: 4 ether}();

        // Approve NPM and SwapRouter
        wqms.approve(address(npm), type(uint256).max);
        usdc.approve(address(npm), type(uint256).max);
        usdt.approve(address(npm), type(uint256).max);
        weth.approve(address(npm), type(uint256).max);
        wbtc.approve(address(npm), type(uint256).max);

        wqms.approve(address(router), type(uint256).max);
        usdc.approve(address(router), type(uint256).max);
        usdt.approve(address(router), type(uint256).max);
        weth.approve(address(router), type(uint256).max);
        wbtc.approve(address(router), type(uint256).max);

        // 3. Seed 4 Curated Concentrated Liquidity Pools
        // Pool 1: WQMS / USDC (0.3%, $0.0842)
        (address poolQmsUsdc, ) = _seedPool(
            npm, address(wqms), address(usdc), 3000, 60, 6000,
            1 ether, 84_200,
            3.5 ether, 1 * 1e6,
            deployer
        );

        // Pool 2: WETH / USDC (0.05%, $3,185.40)
        (address poolWethUsdc, ) = _seedPool(
            npm, address(weth), address(usdc), 500, 10, 3000,
            1 ether, 3_185_400_000,
            50 ether, 200_000 * 1e6,
            deployer
        );

        // Pool 3: WBTC / USDC (0.05%, $94,250.00)
        (address poolWbtcUsdc, ) = _seedPool(
            npm, address(wbtc), address(usdc), 500, 10, 3000,
            1e8, 94_250_000_000,
            3 * 1e8, 300_000 * 1e6,
            deployer
        );

        // Pool 4: USDT / USDC (0.05%, $1.0002)
        (address poolUsdtUsdc, ) = _seedPool(
            npm, address(usdt), address(usdc), 500, 10, 200,
            1e6, 1_000_200,
            250_000 * 1e6, 250_000 * 1e6,
            deployer
        );

        // 4. Execute Initial Swaps on Each Curated Pool (bootstraps real Swap events for D1 OHLCV indexer!)
        _swap(router, address(usdc), address(wqms), 3000, 15_000, deployer); // Buy QMS ($0.015)
        _swap(router, address(wqms), address(usdc), 3000, 0.1 ether, deployer); // Sell 0.1 QMS

        _swap(router, address(usdc), address(weth), 500, 1_000 * 1e6, deployer); // Buy WETH
        _swap(router, address(weth), address(usdc), 500, 0.25 ether, deployer); // Sell WETH

        _swap(router, address(usdc), address(wbtc), 500, 2_500 * 1e6, deployer); // Buy WBTC
        _swap(router, address(wbtc), address(usdc), 500, 0.02 * 1e8, deployer); // Sell WBTC

        _swap(router, address(usdc), address(usdt), 500, 500 * 1e6, deployer); // Buy USDT
        _swap(router, address(usdt), address(usdc), 500, 450 * 1e6, deployer); // Sell USDT

        vm.stopBroadcast();

        bytes32 poolInitCodeHash = keccak256(type(UniswapV3Pool).creationCode);

        console2.log("=== QMS TESTNET 2 (19480) DEPLOYMENT SUMMARY ===");
        console2.log("wqms:", address(wqms));
        console2.log("factory:", address(factory));
        console2.log("positionDescriptor:", address(descriptor));
        console2.log("positionManager:", address(npm));
        console2.log("swapRouter:", address(router));
        console2.log("quoterV2:", address(quoterV2));
        console2.log("usdc:", address(usdc));
        console2.log("usdt:", address(usdt));
        console2.log("weth:", address(weth));
        console2.log("wbtc:", address(wbtc));
        console2.log("poolQmsUsdc:", poolQmsUsdc);
        console2.log("poolWethUsdc:", poolWethUsdc);
        console2.log("poolWbtcUsdc:", poolWbtcUsdc);
        console2.log("poolUsdtUsdc:", poolUsdtUsdc);
        console2.logBytes32(poolInitCodeHash);
    }
}
