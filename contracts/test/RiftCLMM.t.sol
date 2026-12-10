// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Test.sol";
import {UniswapV3Factory} from "../src/core/UniswapV3Factory.sol";
import {IUniswapV3Pool} from "../src/core/interfaces/IUniswapV3Pool.sol";
import {SwapRouter} from "../src/periphery/SwapRouter.sol";
import {ISwapRouter} from "../src/periphery/interfaces/ISwapRouter.sol";
import {NonfungiblePositionManager} from "../src/periphery/NonfungiblePositionManager.sol";
import {INonfungiblePositionManager} from "../src/periphery/interfaces/INonfungiblePositionManager.sol";
import {NonfungibleTokenPositionDescriptor} from "../src/periphery/NonfungibleTokenPositionDescriptor.sol";
import {QuoterV2} from "../src/periphery/lens/QuoterV2.sol";
import {IQuoterV2} from "../src/periphery/interfaces/IQuoterV2.sol";
import {PoolAddress} from "../src/periphery/libraries/PoolAddress.sol";
import {Rift} from "../src/tokens/Rift.sol";
import {Gmic} from "../src/tokens/Gmic.sol";
import {WSIZE} from "../src/tokens/WSIZE.sol";

contract RiftCLMMTest is Test {
    UniswapV3Factory internal factory;
    NonfungibleTokenPositionDescriptor internal descriptor;
    SwapRouter internal router;
    NonfungiblePositionManager internal positionManager;
    QuoterV2 internal quoter;
    Rift internal rft;
    Gmic internal gmic;
    WSIZE internal wsize;

    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);

    // 1:1 sqrtPriceX96 = 2^96
    uint160 internal constant SQRT_PRICE_1_1 = 79228162514264337593543950336;
    uint24 internal constant FEE_MEDIUM = 3000;

    function setUp() public {
        wsize = new WSIZE();
        factory = new UniswapV3Factory();
        descriptor = new NonfungibleTokenPositionDescriptor(address(wsize), bytes32("SIZE"));
        router = new SwapRouter(address(factory), address(wsize));
        positionManager = new NonfungiblePositionManager(
            address(factory),
            address(wsize),
            address(descriptor)
        );
        quoter = new QuoterV2(address(factory), address(wsize));
        rft = new Rift();
        gmic = new Gmic();

        rft.mint(alice, 50_000 ether);
        gmic.mint(alice, 50_000 ether);
        rft.mint(bob, 10_000 ether);
        gmic.mint(bob, 10_000 ether);

        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    function _sortTokens(address a, address b) internal pure returns (address token0, address token1) {
        (token0, token1) = a < b ? (a, b) : (b, a);
    }

    function testFactoryAndPeripheryWiring() public view {
        assertEq(router.factory(), address(factory));
        assertEq(router.WETH9(), address(wsize));
        assertEq(positionManager.factory(), address(factory));
        assertEq(positionManager.WETH9(), address(wsize));
        assertEq(quoter.factory(), address(factory));
        assertEq(quoter.WETH9(), address(wsize));
        assertEq(descriptor.WETH9(), address(wsize));
        assertEq(descriptor.nativeCurrencyLabel(), "SIZE");
        assertEq(factory.feeAmountTickSpacing(500), 10);
        assertEq(factory.feeAmountTickSpacing(3000), 60);
        assertEq(factory.feeAmountTickSpacing(10000), 200);
        assertTrue(factory.poolBytecodeHash() != bytes32(0));
    }

    function testPoolDeployAndFactoryResolvedAddress() public {
        (address t0, address t1) = _sortTokens(address(rft), address(gmic));
        address pool = factory.createPool(t0, t1, FEE_MEDIUM);
        assertTrue(pool != address(0));
        assertEq(factory.getPool(t0, t1, FEE_MEDIUM), pool);

        address computed = PoolAddress.computeAddress(
            address(factory),
            PoolAddress.getPoolKey(address(rft), address(gmic), FEE_MEDIUM)
        );
        assertEq(computed, pool);
    }

    function testFullERC20LiquiditySwapQuoteCollectBurnLifecycle() public {
        (address t0, address t1) = _sortTokens(address(rft), address(gmic));

        // 1. Create & initialize pool at 1:1 price
        address pool = positionManager.createAndInitializePoolIfNecessary(
            t0,
            t1,
            FEE_MEDIUM,
            SQRT_PRICE_1_1
        );
        assertTrue(pool != address(0));

        // 2. Alice approves & mints a full concentrated position [-600, 600]
        vm.startPrank(alice);
        rft.approve(address(positionManager), type(uint256).max);
        gmic.approve(address(positionManager), type(uint256).max);

        (uint256 tokenId, uint128 liquidity, uint256 amount0Used, uint256 amount1Used) =
            positionManager.mint(
                INonfungiblePositionManager.MintParams({
                    token0: t0,
                    token1: t1,
                    fee: FEE_MEDIUM,
                    tickLower: -600,
                    tickUpper: 600,
                    amount0Desired: 5_000 ether,
                    amount1Desired: 5_000 ether,
                    amount0Min: 0,
                    amount1Min: 0,
                    recipient: alice,
                    deadline: block.timestamp + 1 hours
                })
            );
        vm.stopPrank();

        assertGt(tokenId, 0);
        assertGt(liquidity, 0);
        assertGt(amount0Used, 0);
        assertGt(amount1Used, 0);

        // 3. QuoterV2 quotes Bob's 100-token exact input swap
        (uint256 quotedOut, , , ) = quoter.quoteExactInputSingle(
            IQuoterV2.QuoteExactInputSingleParams({
                tokenIn: t0,
                tokenOut: t1,
                amountIn: 100 ether,
                fee: FEE_MEDIUM,
                sqrtPriceLimitX96: 0
            })
        );
        assertGt(quotedOut, 95 ether);

        // 4. Bob executes swap via SwapRouter and receives exact quoted output
        uint256 bobOutBefore = t1 == address(rft) ? rft.balanceOf(bob) : gmic.balanceOf(bob);
        vm.startPrank(bob);
        rft.approve(address(router), type(uint256).max);
        gmic.approve(address(router), type(uint256).max);

        uint256 actualOut = router.exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: t0,
                tokenOut: t1,
                fee: FEE_MEDIUM,
                recipient: bob,
                deadline: block.timestamp + 1 hours,
                amountIn: 100 ether,
                amountOutMinimum: quotedOut,
                sqrtPriceLimitX96: 0
            })
        );
        vm.stopPrank();

        assertEq(actualOut, quotedOut);
        uint256 bobOutAfter = t1 == address(rft) ? rft.balanceOf(bob) : gmic.balanceOf(bob);
        assertEq(bobOutAfter - bobOutBefore, actualOut);

        // 5. Alice decreases all liquidity, collects principal + swap fees, and burns NFT position
        vm.startPrank(alice);
        positionManager.decreaseLiquidity(
            INonfungiblePositionManager.DecreaseLiquidityParams({
                tokenId: tokenId,
                liquidity: liquidity,
                amount0Min: 0,
                amount1Min: 0,
                deadline: block.timestamp + 1 hours
            })
        );

        (uint256 collected0, uint256 collected1) = positionManager.collect(
            INonfungiblePositionManager.CollectParams({
                tokenId: tokenId,
                recipient: alice,
                amount0Max: type(uint128).max,
                amount1Max: type(uint128).max
            })
        );
        positionManager.burn(tokenId);
        vm.stopPrank();

        // Total collected value exceeds withdrawn principal on token0 due to 0.30% LP fee
        assertGt(collected0, amount0Used);
        assertGt(collected1, 0);
    }

    function testHybridERC20AndSRC20PoolMintAndSwap() public {
        // Tests core & periphery TransferHelper dual-selector fallback (ERC20 + SRC20 suint256)
        (address t0, address t1) = _sortTokens(address(rft), address(wsize));
        positionManager.createAndInitializePoolIfNecessary(t0, t1, FEE_MEDIUM, SQRT_PRICE_1_1);

        // Alice wraps 20 SIZE -> WSIZE (SRC20) and provides hybrid RFT/WSIZE liquidity
        vm.startPrank(alice);
        wsize.deposit{value: 20 ether}();
        wsize.approve(address(positionManager), suint256(20 ether));
        rft.approve(address(positionManager), type(uint256).max);

        (uint256 tokenId, uint128 liquidity, , ) = positionManager.mint(
            INonfungiblePositionManager.MintParams({
                token0: t0,
                token1: t1,
                fee: FEE_MEDIUM,
                tickLower: -1200,
                tickUpper: 1200,
                amount0Desired: 10 ether,
                amount1Desired: 10 ether,
                amount0Min: 0,
                amount1Min: 0,
                recipient: alice,
                deadline: block.timestamp + 1 hours
            })
        );
        vm.stopPrank();

        assertGt(tokenId, 0);
        assertGt(liquidity, 0);

        // Bob swaps 1 RFT (ERC20) -> WSIZE (SRC20) through hybrid TransferHelper fallback!
        vm.startPrank(bob);
        rft.approve(address(router), 1 ether);
        uint256 wsizeOut = router.exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: address(rft),
                tokenOut: address(wsize),
                fee: FEE_MEDIUM,
                recipient: bob,
                deadline: block.timestamp + 1 hours,
                amountIn: 1 ether,
                amountOutMinimum: 0.9 ether,
                sqrtPriceLimitX96: 0
            })
        );

        assertEq(wsize.balanceOf(bob), wsizeOut);

        // Bob swaps WSIZE (SRC20) -> RFT (ERC20) back!
        wsize.approve(address(router), suint256(wsizeOut));
        uint256 rftOut = router.exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: address(wsize),
                tokenOut: address(rft),
                fee: FEE_MEDIUM,
                recipient: bob,
                deadline: block.timestamp + 1 hours,
                amountIn: wsizeOut,
                amountOutMinimum: 0.8 ether,
                sqrtPriceLimitX96: 0
            })
        );
        vm.stopPrank();

        assertGt(rftOut, 0.8 ether);
    }

    function testWSIZEDepositTransferWithdrawAndAccessControl() public {
        vm.startPrank(alice);
        wsize.deposit{value: 5 ether}();
        assertEq(wsize.balanceOf(alice), 5 ether);
        assertEq(wsize.totalSupply(), 5 ether);

        wsize.transfer(bob, suint256(2 ether));
        assertEq(wsize.balanceOf(alice), 3 ether);

        uint256 aliceEthBefore = alice.balance;
        wsize.withdraw(suint256(1 ether));
        assertEq(alice.balance, aliceEthBefore + 1 ether);
        assertEq(wsize.balanceOf(alice), 2 ether);
        assertEq(wsize.totalSupply(), 4 ether);

        wsize.approve(bob, suint256(1 ether));
        assertEq(wsize.allowance(alice, bob), 1 ether);
        vm.stopPrank();

        // Bob can view his own balance and his spender allowance, but NOT Alice's balance
        vm.startPrank(bob);
        assertEq(wsize.balanceOf(bob), 2 ether);
        assertEq(wsize.allowance(alice, bob), 1 ether);
        vm.expectRevert("Unauthorized: Only owner can view balance");
        wsize.balanceOf(alice);

        wsize.transferFrom(alice, bob, suint256(1 ether));
        assertEq(wsize.balanceOf(bob), 3 ether);
        vm.stopPrank();

        // Random third party cannot read allowance
        vm.prank(address(0xCAFE));
        vm.expectRevert("Unauthorized: Not owner or spender");
        wsize.allowance(alice, bob);
    }

    function testTokenFaucetCapAndCooldownEnforcement() public {
        address user = address(0x1234);
        vm.warp(100_000);

        // Exceeding faucet cap reverts
        vm.prank(user);
        vm.expectRevert("Exceeds faucet cap");
        rft.mint(user, 2000 ether);

        // Valid faucet mint succeeds
        vm.prank(user);
        rft.mint(user, 500 ether);
        assertEq(rft.balanceOf(user), 500 ether);

        // Immediate second mint reverts during 24h cooldown
        vm.prank(user);
        vm.expectRevert("Faucet cooldown active");
        rft.mint(user, 100 ether);

        // After 24h cooldown succeeds again
        vm.warp(block.timestamp + 86400);
        vm.prank(user);
        rft.mint(user, 100 ether);
        assertEq(rft.balanceOf(user), 600 ether);
    }

    function testFuzz_WSIZEDepositAndWithdraw(uint96 amt) public {
        amt = uint96(bound(amt, 1, 50 ether));
        vm.deal(alice, uint256(amt) + 1 ether);

        uint256 ethBefore = alice.balance;
        vm.startPrank(alice);
        wsize.deposit{value: amt}();
        assertEq(wsize.balanceOf(alice), amt);

        wsize.withdraw(suint256(amt));
        assertEq(wsize.balanceOf(alice), 0);
        assertEq(alice.balance, ethBefore);
        vm.stopPrank();
    }
}
