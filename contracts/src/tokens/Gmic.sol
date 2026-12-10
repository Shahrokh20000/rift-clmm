// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

contract Gmic {
    string public constant name = "Gmic";
    string public constant symbol = "GMIC";
    uint8 public constant decimals = 18;
    uint256 public constant MAX_FAUCET_MINT = 1000 * 10 ** 18;
    uint256 public constant FAUCET_COOLDOWN = 86400;

    uint256 public totalSupply;
    address public immutable OWNER;

    mapping(address => uint256) public _balances;
    mapping(address => mapping(address => uint256)) public _allowances;
    mapping(address => uint256) public faucetTimeout;

    event Transfer(address indexed from, address indexed to, uint256 amount);
    event Approval(
        address indexed owner,
        address indexed spender,
        uint256 amount
    );

    constructor() {
        OWNER = msg.sender;
        uint256 initialSupply = 10000 * 10 ** 18;
        totalSupply = initialSupply;
        _balances[msg.sender] = initialSupply;

        emit Transfer(address(0), msg.sender, initialSupply);
    }

    modifier onlyOwner() {
        require(msg.sender == OWNER, "ON");
        _;
    }

    function balanceOf(address account) public view returns (uint256) {
        return _balances[account];
    }

    function allowance(
        address owner,
        address spender
    ) public view returns (uint256) {
        return _allowances[owner][spender];
    }

    function transfer(address to, uint256 amount) public returns (bool) {
        require(to != address(0), "Zero address");
        require(_balances[msg.sender] >= amount, "Insufficient balance");
        _balances[msg.sender] -= amount;
        _balances[to] += amount;
        emit Transfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) public returns (bool) {
        _allowances[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(
        address from,
        address to,
        uint256 amount
    ) public returns (bool) {
        require(to != address(0), "Zero address");
        require(
            _allowances[from][msg.sender] >= amount,
            "Insufficient allowance"
        );
        require(_balances[from] >= amount, "Insufficient balance");

        if (_allowances[from][msg.sender] != type(uint256).max) {
            _allowances[from][msg.sender] -= amount;
        }
        _balances[from] -= amount;
        _balances[to] += amount;

        emit Transfer(from, to, amount);
        return true;
    }

    function mint(address to, uint256 amount) public {
        require(to != address(0), "Zero address");
        if (msg.sender == OWNER) {
            totalSupply += amount;
            _balances[to] += amount;
            emit Transfer(address(0), to, amount);
        } else {
            require(amount > 0 && amount <= MAX_FAUCET_MINT, "Exceeds faucet cap");
            require(
                faucetTimeout[msg.sender] == 0 ||
                    block.timestamp - faucetTimeout[msg.sender] >= FAUCET_COOLDOWN,
                "Faucet cooldown active"
            );
            faucetTimeout[msg.sender] = block.timestamp;
            totalSupply += amount;
            _balances[to] += amount;
            emit Transfer(address(0), to, amount);
        }
    }

    function burn(address from, uint256 amount) public onlyOwner {
        require(_balances[from] >= amount, "Insufficient balance");
        _balances[from] -= amount;
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
    }
}
