// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title CreatorShieldRegistry
 * @notice Deployed on Polygon Amoy Testnet (Chain ID 80002) at:
 *         0x39ED559626BD40746F85097cc842Ef36CC53f2fe
 *         Stores immutable SHA-256 content hashes, creator wallet addresses,
 *         and block timestamps on-chain while video files remain off-chain.
 */
contract CreatorShieldRegistry {
    struct ContentRecord {
        address creator;
        uint256 timestamp;
        bool exists;
    }

    mapping(bytes32 => ContentRecord) private records;

    event ContentRegistered(
        bytes32 indexed contentHash,
        address indexed creator,
        uint256 timestamp
    );

    error HashAlreadyRegistered(bytes32 contentHash);
    error InvalidContentHash();

    /**
     * @notice Register a unique SHA-256 content hash on Polygon Amoy.
     */
    function registerContent(bytes32 contentHash) external {
        if (contentHash == bytes32(0)) revert InvalidContentHash();
        if (records[contentHash].exists) revert HashAlreadyRegistered(contentHash);

        uint256 ts = block.timestamp;
        records[contentHash] = ContentRecord({
            creator: msg.sender,
            timestamp: ts,
            exists: true
        });

        emit ContentRegistered(contentHash, msg.sender, ts);
    }

    /**
     * @notice Verify whether a SHA-256 content hash is registered on-chain.
     */
    function verifyContent(bytes32 contentHash)
        external
        view
        returns (address creator, uint256 timestamp, bool exists)
    {
        ContentRecord memory rec = records[contentHash];
        return (rec.creator, rec.timestamp, rec.exists);
    }
}
