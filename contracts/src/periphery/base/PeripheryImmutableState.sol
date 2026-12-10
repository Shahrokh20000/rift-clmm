// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import '../interfaces/IPeripheryImmutableState.sol';

/// @title Immutable state
/// @notice Immutable state used by periphery contracts
abstract contract PeripheryImmutableState is IPeripheryImmutableState {
    /// @inheritdoc IPeripheryImmutableState
    address public immutable override factory;
    /// @inheritdoc IPeripheryImmutableState
    address public immutable override WETH9;

    constructor(address _factory, address _WETH9) {
        require(_factory != address(0) && _WETH9 != address(0), 'Zero address');
        factory = _factory;
        WETH9 = _WETH9;
    }
}
