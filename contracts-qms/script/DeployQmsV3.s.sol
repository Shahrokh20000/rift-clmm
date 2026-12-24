// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "forge-std/Script.sol";
import "forge-std/console2.sol";

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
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

/// @title DeployQmsV3
/// @notice Deploys official Uniswap V3 (Solidity 0.8) core & periphery wired to
///         QMS Testnet 2's canonical token suite (aligned with testnet.qwap.xyz),
///         seeds 4 curated concentrated liquidity pools, and executes initial swaps.
contract DeployQmsV3 is Script {
    // Canonical QMS Testnet 2 (Chain ID 19480) tokens (aligned with testnet.qwap.xyz)
    address internal constant CANONICAL_WQMS = 0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34;
    address internal constant CANONICAL_USDC = 0xDd4D61DF875cc613E1372c78827a5F4C2741bf11;
    address internal constant CANONICAL_USDT = 0x5D1386fC130143F92511bC2D18124D3E414ed429;
    address internal constant CANONICAL_WETH = 0x43D7c8434A5290a32C8725224870ad6f85132a31;
    address internal constant CANONICAL_WBTC = 0x5eBfE302200a5b22E182a5C0D10444Fe44b2A678;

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

        // 1. Deploy Official Uniswap V3 (Solidity 0.8.24) Core & Periphery wired to Canonical WQMS
        UniswapV3Factory factory = new UniswapV3Factory();
        NonfungibleTokenPositionDescriptor descriptor =
            new NonfungibleTokenPositionDescriptor(CANONICAL_WQMS, bytes32("QMS"));
        NonfungiblePositionManager npm =
            new NonfungiblePositionManager(address(factory), CANONICAL_WQMS, address(descriptor));
        SwapRouter router = new SwapRouter(address(factory), CANONICAL_WQMS);
        QuoterV2 quoterV2 = new QuoterV2(address(factory), CANONICAL_WQMS);

        // 2. Approve Canonical Tokens for NonfungiblePositionManager & SwapRouter
        IERC20(CANONICAL_WQMS).approve(address(npm), type(uint256).max);
        IERC20(CANONICAL_USDC).approve(address(npm), type(uint256).max);
        IERC20(CANONICAL_USDT).approve(address(npm), type(uint256).max);
        IERC20(CANONICAL_WETH).approve(address(npm), type(uint256).max);
        IERC20(CANONICAL_WBTC).approve(address(npm), type(uint256).max);

        IERC20(CANONICAL_WQMS).approve(address(router), type(uint256).max);
        IERC20(CANONICAL_USDC).approve(address(router), type(uint256).max);
        IERC20(CANONICAL_USDT).approve(address(router), type(uint256).max);
        IERC20(CANONICAL_WETH).approve(address(router), type(uint256).max);
        IERC20(CANONICAL_WBTC).approve(address(router), type(uint256).max);

        // 3. Seed 4 Curated Concentrated Liquidity Pools using Canonical Tokens (priced at live Qwap spot!)
        // Pool 1: WQMS / USDC (0.30%, ~$0.4981)
        (address poolQmsUsdc, ) = _seedPool(
            npm, CANONICAL_WQMS, CANONICAL_USDC, 3000, 60, 3000,
            1 ether, 498_100,
            2.0 ether, 1_000_000,
            deployer
        );

        // Pool 2: WETH / USDC (0.05%, ~$1,551.08)
        (address poolWethUsdc, ) = _seedPool(
            npm, CANONICAL_WETH, CANONICAL_USDC, 500, 10, 3000,
            1 ether, 1_551_080_000,
            0.00048 ether, 750_000,
            deployer
        );

        // Pool 3: WBTC / USDC (0.05%, ~$47,793.65)
        (address poolWbtcUsdc, ) = _seedPool(
            npm, CANONICAL_WBTC, CANONICAL_USDC, 500, 10, 3000,
            1e8, 47_793_650_000,
            1_550, 750_000,
            deployer
        );

        // Pool 4: USDT / USDC (0.05%, ~$1.0000)
        (address poolUsdtUsdc, ) = _seedPool(
            npm, CANONICAL_USDT, CANONICAL_USDC, 500, 10, 200,
            1e6, 1_000_000,
            500_000, 500_000,
            deployer
        );

        // 4. Execute Initial Live Buy/Sell Swaps on Each Pool (bootstraps Cloudflare D1 OHLCV candles!)
        _swap(router, CANONICAL_USDC, CANONICAL_WQMS, 3000, 20_000, deployer);          // Buy QMS ($0.02)
        _swap(router, CANONICAL_WQMS, CANONICAL_USDC, 3000, 0.035 ether, deployer);     // Sell 0.035 QMS

        _swap(router, CANONICAL_USDC, CANONICAL_WETH, 500, 20_000, deployer);           // Buy WETH ($0.02)
        _swap(router, CANONICAL_WETH, CANONICAL_USDC, 500, 0.000012 ether, deployer);   // Sell WETH

        _swap(router, CANONICAL_USDC, CANONICAL_WBTC, 500, 20_000, deployer);           // Buy WBTC ($0.02)
        _swap(router, CANONICAL_WBTC, CANONICAL_USDC, 500, 38, deployer);               // Sell 38 sat WBTC

        _swap(router, CANONICAL_USDC, CANONICAL_USDT, 500, 20_000, deployer);           // Buy USDT ($0.02)
        _swap(router, CANONICAL_USDT, CANONICAL_USDC, 500, 19_000, deployer);           // Sell 0.019 USDT

        vm.stopBroadcast();

        bytes32 poolInitCodeHash = keccak256(type(UniswapV3Pool).creationCode);

        console2.log("=== QMS TESTNET 2 (19480) CANONICAL DEPLOYMENT SUMMARY ===");
        console2.log("wqms (canonical):", CANONICAL_WQMS);
        console2.log("factory:", address(factory));
        console2.log("positionDescriptor:", address(descriptor));
        console2.log("positionManager:", address(npm));
        console2.log("swapRouter:", address(router));
        console2.log("quoterV2:", address(quoterV2));
        console2.log("usdc (canonical):", CANONICAL_USDC);
        console2.log("usdt (canonical):", CANONICAL_USDT);
        console2.log("weth (canonical):", CANONICAL_WETH);
        console2.log("wbtc (canonical):", CANONICAL_WBTC);
        console2.log("poolQmsUsdc:", poolQmsUsdc);
        console2.log("poolWethUsdc:", poolWethUsdc);
        console2.log("poolWbtcUsdc:", poolWbtcUsdc);
        console2.log("poolUsdtUsdc:", poolUsdtUsdc);
        console2.logBytes32(poolInitCodeHash);
    }
}
