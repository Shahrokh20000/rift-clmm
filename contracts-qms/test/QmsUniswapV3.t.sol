// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "forge-std/Test.sol";

import {UniswapV3Factory} from "../src/v3-core/UniswapV3Factory.sol";
import {UniswapV3Pool} from "../src/v3-core/UniswapV3Pool.sol";
import {IUniswapV3Pool} from "../src/v3-core/interfaces/IUniswapV3Pool.sol";
import {SwapRouter} from "../src/v3-periphery/SwapRouter.sol";
import {ISwapRouter} from "../src/v3-periphery/interfaces/ISwapRouter.sol";
import {NonfungiblePositionManager} from "../src/v3-periphery/NonfungiblePositionManager.sol";
import {INonfungiblePositionManager} from "../src/v3-periphery/interfaces/INonfungiblePositionManager.sol";
import {NonfungibleTokenPositionDescriptor} from "../src/v3-periphery/NonfungibleTokenPositionDescriptor.sol";
import {QuoterV2} from "../src/v3-periphery/lens/QuoterV2.sol";
import {IQuoterV2} from "../src/v3-periphery/interfaces/IQuoterV2.sol";
import {PoolAddress} from "../src/v3-periphery/libraries/PoolAddress.sol";
import {WQMS} from "../src/tokens/WQMS.sol";
import {MockERC20} from "../src/tokens/MockERC20.sol";

contract QmsUniswapV3Test is Test {
    UniswapV3Factory internal factory;
    WQMS internal wqms;
    NonfungibleTokenPositionDescriptor internal descriptor;
    NonfungiblePositionManager internal npm;
    SwapRouter internal router;
    QuoterV2 internal quoter;

    MockERC20 internal tokenA;
    MockERC20 internal tokenB;
    MockERC20 internal tokenC;

    address internal lp = address(0xA11CE);
    address internal trader = address(0xB0B);

    // 1:1 sqrtPriceX96 = 2^96
    uint160 internal constant SQRT_PRICE_1_1 = 79228162514264337593543950336;
    uint24 internal constant FEE_MEDIUM = 3000;

    function setUp() public {
        wqms = new WQMS();
        factory = new UniswapV3Factory();
        descriptor = new NonfungibleTokenPositionDescriptor(address(wqms), bytes32("QMS"));
        npm = new NonfungiblePositionManager(address(factory), address(wqms), address(descriptor));
        router = new SwapRouter(address(factory), address(wqms));
        quoter = new QuoterV2(address(factory), address(wqms));

        tokenA = new MockERC20("USD Coin", "USDC", 18);
        tokenB = new MockERC20("Wrapped Ether", "WETH", 18);
        tokenC = new MockERC20("Wrapped Bitcoin", "WBTC", 18);

        vm.deal(lp, 1000 ether);
        vm.deal(trader, 1000 ether);

        tokenA.mint(lp, 1_000_000 ether);
        tokenB.mint(lp, 1_000_000 ether);
        tokenC.mint(lp, 1_000_000 ether);

        tokenA.mint(trader, 100_000 ether);
        tokenB.mint(trader, 100_000 ether);
        tokenC.mint(trader, 100_000 ether);
    }

    function _sortTokens(address a, address b) internal pure returns (address t0, address t1) {
        (t0, t1) = a < b ? (a, b) : (b, a);
    }

    function _createAndSeedPool(address a, address b, uint256 amount0, uint256 amount1)
        internal
        returns (address pool, uint256 tokenId)
    {
        (address t0, address t1) = _sortTokens(a, b);
        vm.startPrank(lp);
        pool = npm.createAndInitializePoolIfNecessary(t0, t1, FEE_MEDIUM, SQRT_PRICE_1_1);

        MockERC20(t0).approve(address(npm), type(uint256).max);
        MockERC20(t1).approve(address(npm), type(uint256).max);

        (tokenId, , , ) = npm.mint(
            INonfungiblePositionManager.MintParams({
                token0: t0,
                token1: t1,
                fee: FEE_MEDIUM,
                tickLower: -60000,
                tickUpper: 60000,
                amount0Desired: amount0,
                amount1Desired: amount1,
                amount0Min: 0,
                amount1Min: 0,
                recipient: lp,
                deadline: block.timestamp + 1 hours
            })
        );
        vm.stopPrank();
    }

    function test_PoolInitCodeHashMatchesCreate2() public {
        bytes32 runtimeHash = keccak256(type(UniswapV3Pool).creationCode);
        assertEq(runtimeHash, PoolAddress.POOL_INIT_CODE_HASH, "POOL_INIT_CODE_HASH mismatch");

        (address t0, address t1) = _sortTokens(address(tokenA), address(tokenB));
        address deployedPool = factory.createPool(t0, t1, FEE_MEDIUM);
        address computed = PoolAddress.computeAddress(
            address(factory),
            PoolAddress.PoolKey({token0: t0, token1: t1, fee: FEE_MEDIUM})
        );
        assertEq(deployedPool, computed, "CREATE2 computed pool address mismatch");
    }

    function test_WqmsDepositAndWithdraw() public {
        vm.startPrank(trader);
        uint256 beforeBal = trader.balance;
        wqms.deposit{value: 5 ether}();
        assertEq(wqms.balanceOf(trader), 5 ether);
        wqms.withdraw(2 ether);
        assertEq(wqms.balanceOf(trader), 3 ether);
        assertEq(trader.balance, beforeBal - 3 ether);
        vm.stopPrank();
    }

    function test_MintQuoteAndExactInputSingleSwap() public {
        (address pool, uint256 tokenId) = _createAndSeedPool(address(tokenA), address(tokenB), 100_000 ether, 100_000 ether);
        assertTrue(pool != address(0));
        assertGt(tokenId, 0);

        uint256 amountIn = 1_000 ether;

        // Quote via official QuoterV2
        (uint256 quotedOut, , , ) = quoter.quoteExactInputSingle(
            IQuoterV2.QuoteExactInputSingleParams({
                tokenIn: address(tokenA),
                tokenOut: address(tokenB),
                amountIn: amountIn,
                fee: FEE_MEDIUM,
                sqrtPriceLimitX96: 0
            })
        );
        assertGt(quotedOut, 900 ether, "Quoted output too small");

        // Execute exactInputSingle via SwapRouter
        vm.startPrank(trader);
        tokenA.approve(address(router), amountIn);
        uint256 outBalBefore = tokenB.balanceOf(trader);
        uint256 actualOut = router.exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: address(tokenA),
                tokenOut: address(tokenB),
                fee: FEE_MEDIUM,
                recipient: trader,
                deadline: block.timestamp + 1 hours,
                amountIn: amountIn,
                amountOutMinimum: quotedOut,
                sqrtPriceLimitX96: 0
            })
        );
        vm.stopPrank();

        assertEq(actualOut, quotedOut, "Actual swap output must match QuoterV2");
        assertEq(tokenB.balanceOf(trader) - outBalBefore, actualOut);
    }

    function test_MultiHopSwapAndFeeCollectionAndBurn() public {
        (, uint256 tokenIdAB) = _createAndSeedPool(address(tokenA), address(tokenB), 50_000 ether, 50_000 ether);
        _createAndSeedPool(address(tokenB), address(tokenC), 50_000 ether, 50_000 ether);

        bytes memory path = abi.encodePacked(address(tokenA), FEE_MEDIUM, address(tokenB), FEE_MEDIUM, address(tokenC));
        uint256 amountIn = 500 ether;

        (uint256 quotedOut, , , ) = quoter.quoteExactInput(path, amountIn);
        assertGt(quotedOut, 450 ether);

        vm.startPrank(trader);
        tokenA.approve(address(router), amountIn);
        uint256 actualOut = router.exactInput(
            ISwapRouter.ExactInputParams({
                path: path,
                recipient: trader,
                deadline: block.timestamp + 1 hours,
                amountIn: amountIn,
                amountOutMinimum: quotedOut
            })
        );
        vm.stopPrank();
        assertEq(actualOut, quotedOut);

        // Decrease full liquidity, collect principal + earned fees, and burn NFT
        (, , , , , , , uint128 liquidity, , , , ) = npm.positions(tokenIdAB);
        assertGt(liquidity, 0);

        vm.startPrank(lp);
        npm.decreaseLiquidity(
            INonfungiblePositionManager.DecreaseLiquidityParams({
                tokenId: tokenIdAB,
                liquidity: liquidity,
                amount0Min: 0,
                amount1Min: 0,
                deadline: block.timestamp + 1 hours
            })
        );
        (uint256 collected0, uint256 collected1) = npm.collect(
            INonfungiblePositionManager.CollectParams({
                tokenId: tokenIdAB,
                recipient: lp,
                amount0Max: type(uint128).max,
                amount1Max: type(uint128).max
            })
        );
        assertGt(collected0 + collected1, 0);
        npm.burn(tokenIdAB);
        vm.stopPrank();

        assertEq(npm.balanceOf(lp), 1, "Only pool B/C NFT should remain");
    }

    function test_NativeQmsSwapThroughWqmsPool() public {
        // Seed WQMS / USDC pool using native QMS via multicall
        (address t0, address t1) = _sortTokens(address(wqms), address(tokenA));
        vm.startPrank(lp);
        npm.createAndInitializePoolIfNecessary(t0, t1, FEE_MEDIUM, SQRT_PRICE_1_1);
        tokenA.approve(address(npm), type(uint256).max);
        wqms.deposit{value: 50 ether}();
        wqms.approve(address(npm), type(uint256).max);

        npm.mint(
            INonfungiblePositionManager.MintParams({
                token0: t0,
                token1: t1,
                fee: FEE_MEDIUM,
                tickLower: -60000,
                tickUpper: 60000,
                amount0Desired: 50 ether,
                amount1Desired: 50 ether,
                amount0Min: 0,
                amount1Min: 0,
                recipient: lp,
                deadline: block.timestamp + 1 hours
            })
        );
        vm.stopPrank();

        // Trader swaps 1 native QMS -> tokenA
        vm.startPrank(trader);
        uint256 beforeTokenA = tokenA.balanceOf(trader);
        uint256 out = router.exactInputSingle{value: 1 ether}(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: address(wqms),
                tokenOut: address(tokenA),
                fee: FEE_MEDIUM,
                recipient: trader,
                deadline: block.timestamp + 1 hours,
                amountIn: 1 ether,
                amountOutMinimum: 0,
                sqrtPriceLimitX96: 0
            })
        );
        vm.stopPrank();

        assertGt(out, 0.9 ether);
        assertEq(tokenA.balanceOf(trader) - beforeTokenA, out);
    }
}
