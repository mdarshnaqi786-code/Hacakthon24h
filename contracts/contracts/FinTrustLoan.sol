// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title FinTrustLoan
 * @notice Simulated smart lending lifecycle contract for the FinTrust local Hardhat network.
 * @dev Handles loan registration, lender/admin approval or rejection, simulated disbursement,
 *      repayment accounting, and strict state-transition validation. Does not move real funds.
 */
contract FinTrustLoan {
    enum LoanStatus {
        None,
        Registered,
        Approved,
        Rejected,
        Disbursed,
        Repaid
    }

    struct LoanRecord {
        string loanId;
        address borrower;
        uint256 approvedAmount;
        uint256 repaymentAmount;
        uint256 durationMonths;
        uint256 amountRepaid;
        uint256 outstandingBalance;
        LoanStatus status;
        address decisionBy;
        uint256 createdAt;
        uint256 decidedAt;
        uint256 disbursedAt;
        string decisionReason;
    }

    struct TransactionRecord {
        string action;
        address actor;
        uint256 amount;
        uint256 timestamp;
    }

    struct DocumentReference {
        string documentId;
        string ipfsCid;
        bytes32 contentHash;
        address recordedBy;
        uint256 timestamp;
    }

    address public admin;
    mapping(address => bool) public authorizedLenders;
    mapping(bytes32 => LoanRecord) private loans;
    mapping(bytes32 => TransactionRecord[]) private loanTransactions;
    string[] private allLoanIds;
    mapping(bytes32 => DocumentReference[]) private loanDocuments;

    error UnauthorizedAdmin(address caller);
    error UnauthorizedLender(address caller);
    error UnauthorizedBorrower(address caller);
    error InvalidLoanParameters();
    error LoanAlreadyExists(string loanId);
    error LoanNotFound(string loanId);
    error LoanNotPending(string loanId, LoanStatus currentStatus);
    error LoanNotApproved(string loanId, LoanStatus currentStatus);
    error LoanAlreadyDisbursed(string loanId);
    error LoanNotDisbursed(string loanId, LoanStatus currentStatus);
    error ZeroAmount();
    error RepaymentExceedsOutstanding(uint256 attempted, uint256 outstanding);

    event LenderAuthorizationUpdated(address indexed account, bool authorized);
    event LoanRegistered(
        string indexed loanIdIndex,
        string loanId,
        address indexed borrower,
        uint256 approvedAmount,
        uint256 repaymentAmount,
        uint256 durationMonths
    );
    event LoanApproved(
        string indexed loanIdIndex,
        string loanId,
        address indexed approver,
        uint256 approvedAmount,
        uint256 repaymentAmount,
        string reason
    );
    event LoanRejected(
        string indexed loanIdIndex,
        string loanId,
        address indexed reviewer,
        string reason
    );
    event LoanDisbursed(
        string indexed loanIdIndex,
        string loanId,
        address indexed borrower,
        uint256 amount,
        uint256 timestamp
    );
    event RepaymentMade(
        string indexed loanIdIndex,
        string loanId,
        address indexed payer,
        uint256 amount,
        uint256 totalRepaid,
        uint256 outstandingBalance,
        uint256 timestamp
    );
    event LoanCompleted(
        string indexed loanIdIndex,
        string loanId,
        uint256 timestamp
    );
    event DocumentReferenced(
        string indexed loanIdIndex,
        string loanId,
        string documentId,
        string ipfsCid,
        bytes32 contentHash,
        address indexed recordedBy,
        uint256 timestamp
    );

    modifier onlyAdmin() {
        if (msg.sender != admin) revert UnauthorizedAdmin(msg.sender);
        _;
    }

    modifier onlyLenderOrAdmin() {
        if (msg.sender != admin && !authorizedLenders[msg.sender]) {
            revert UnauthorizedLender(msg.sender);
        }
        _;
    }

    constructor() {
        admin = msg.sender;
        authorizedLenders[msg.sender] = true;
        emit LenderAuthorizationUpdated(msg.sender, true);
    }

    function _loanKey(string memory loanId) private pure returns (bytes32) {
        return keccak256(bytes(loanId));
    }

    function setLenderAuthorization(address account, bool authorized) external onlyAdmin {
        if (account == address(0)) revert InvalidLoanParameters();
        authorizedLenders[account] = authorized;
        emit LenderAuthorizationUpdated(account, authorized);
    }

    function registerLoan(
        string calldata loanId,
        address borrower,
        uint256 approvedAmount,
        uint256 repaymentAmount,
        uint256 durationMonths
    ) external onlyLenderOrAdmin {
        if (
            bytes(loanId).length == 0 ||
            borrower == address(0) ||
            approvedAmount == 0 ||
            repaymentAmount == 0 ||
            durationMonths == 0
        ) {
            revert InvalidLoanParameters();
        }

        bytes32 key = _loanKey(loanId);
        if (loans[key].status != LoanStatus.None) {
            revert LoanAlreadyExists(loanId);
        }

        loans[key] = LoanRecord({
            loanId: loanId,
            borrower: borrower,
            approvedAmount: approvedAmount,
            repaymentAmount: repaymentAmount,
            durationMonths: durationMonths,
            amountRepaid: 0,
            outstandingBalance: 0,
            status: LoanStatus.Registered,
            decisionBy: address(0),
            createdAt: block.timestamp,
            decidedAt: 0,
            disbursedAt: 0,
            decisionReason: ""
        });
        allLoanIds.push(loanId);

        loanTransactions[key].push(
            TransactionRecord({
                action: "LoanRegistered",
                actor: msg.sender,
                amount: approvedAmount,
                timestamp: block.timestamp
            })
        );

        emit LoanRegistered(
            loanId,
            loanId,
            borrower,
            approvedAmount,
            repaymentAmount,
            durationMonths
        );
    }

    function approveLoan(
        string calldata loanId,
        uint256 approvedAmount,
        uint256 repaymentAmount,
        string calldata reason
    ) external onlyLenderOrAdmin {
        bytes32 key = _loanKey(loanId);
        LoanRecord storage loan = loans[key];
        if (loan.status == LoanStatus.None) revert LoanNotFound(loanId);
        if (loan.status != LoanStatus.Registered) {
            revert LoanNotPending(loanId, loan.status);
        }
        if (approvedAmount == 0 || repaymentAmount == 0 || bytes(reason).length == 0) {
            revert InvalidLoanParameters();
        }

        loan.approvedAmount = approvedAmount;
        loan.repaymentAmount = repaymentAmount;
        loan.status = LoanStatus.Approved;
        loan.decisionBy = msg.sender;
        loan.decidedAt = block.timestamp;
        loan.decisionReason = reason;

        loanTransactions[key].push(
            TransactionRecord({
                action: "LoanApproved",
                actor: msg.sender,
                amount: approvedAmount,
                timestamp: block.timestamp
            })
        );

        emit LoanApproved(
            loanId,
            loanId,
            msg.sender,
            approvedAmount,
            repaymentAmount,
            reason
        );
    }

    function rejectLoan(
        string calldata loanId,
        string calldata reason
    ) external onlyLenderOrAdmin {
        bytes32 key = _loanKey(loanId);
        LoanRecord storage loan = loans[key];
        if (loan.status == LoanStatus.None) revert LoanNotFound(loanId);
        if (loan.status != LoanStatus.Registered) {
            revert LoanNotPending(loanId, loan.status);
        }
        if (bytes(reason).length == 0) revert InvalidLoanParameters();

        loan.approvedAmount = 0;
        loan.repaymentAmount = 0;
        loan.status = LoanStatus.Rejected;
        loan.decisionBy = msg.sender;
        loan.decidedAt = block.timestamp;
        loan.decisionReason = reason;

        loanTransactions[key].push(
            TransactionRecord({
                action: "LoanRejected",
                actor: msg.sender,
                amount: 0,
                timestamp: block.timestamp
            })
        );

        emit LoanRejected(loanId, loanId, msg.sender, reason);
    }

    function disburseLoan(string calldata loanId) external onlyLenderOrAdmin {
        bytes32 key = _loanKey(loanId);
        LoanRecord storage loan = loans[key];
        if (loan.status == LoanStatus.None) revert LoanNotFound(loanId);
        if (
            loan.status == LoanStatus.Disbursed ||
            loan.status == LoanStatus.Repaid
        ) {
            revert LoanAlreadyDisbursed(loanId);
        }
        if (loan.status != LoanStatus.Approved) {
            revert LoanNotApproved(loanId, loan.status);
        }

        loan.status = LoanStatus.Disbursed;
        loan.outstandingBalance = loan.repaymentAmount;
        loan.disbursedAt = block.timestamp;

        loanTransactions[key].push(
            TransactionRecord({
                action: "LoanDisbursed",
                actor: msg.sender,
                amount: loan.approvedAmount,
                timestamp: block.timestamp
            })
        );

        emit LoanDisbursed(
            loanId,
            loanId,
            loan.borrower,
            loan.approvedAmount,
            block.timestamp
        );
    }

    function makeRepayment(
        string calldata loanId,
        uint256 amount
    ) external payable {
        bytes32 key = _loanKey(loanId);
        LoanRecord storage loan = loans[key];
        if (loan.status == LoanStatus.None) revert LoanNotFound(loanId);
        if (
            msg.sender != loan.borrower &&
            msg.sender != admin &&
            !authorizedLenders[msg.sender]
        ) {
            revert UnauthorizedBorrower(msg.sender);
        }
        if (loan.status != LoanStatus.Disbursed) {
            revert LoanNotDisbursed(loanId, loan.status);
        }

        uint256 paymentAmount = amount > 0 ? amount : msg.value;
        if (paymentAmount == 0) revert ZeroAmount();
        if (paymentAmount > loan.outstandingBalance) {
            revert RepaymentExceedsOutstanding(
                paymentAmount,
                loan.outstandingBalance
            );
        }

        loan.amountRepaid += paymentAmount;
        loan.outstandingBalance -= paymentAmount;

        loanTransactions[key].push(
            TransactionRecord({
                action: "RepaymentMade",
                actor: msg.sender,
                amount: paymentAmount,
                timestamp: block.timestamp
            })
        );

        emit RepaymentMade(
            loanId,
            loanId,
            msg.sender,
            paymentAmount,
            loan.amountRepaid,
            loan.outstandingBalance,
            block.timestamp
        );

        if (loan.outstandingBalance == 0) {
            loan.status = LoanStatus.Repaid;
            loanTransactions[key].push(
                TransactionRecord({
                    action: "LoanCompleted",
                    actor: msg.sender,
                    amount: 0,
                    timestamp: block.timestamp
                })
            );
            emit LoanCompleted(loanId, loanId, block.timestamp);
        }
    }

    function isLoanRegistered(string calldata loanId) external view returns (bool) {
        return loans[_loanKey(loanId)].status != LoanStatus.None;
    }

    function getLoan(
        string calldata loanId
    ) external view returns (LoanRecord memory) {
        LoanRecord memory loan = loans[_loanKey(loanId)];
        if (loan.status == LoanStatus.None) revert LoanNotFound(loanId);
        return loan;
    }

    function getLoanTransactions(
        string calldata loanId
    ) external view returns (TransactionRecord[] memory) {
        bytes32 key = _loanKey(loanId);
        if (loans[key].status == LoanStatus.None) revert LoanNotFound(loanId);
        return loanTransactions[key];
    }

    function recordDocumentReference(
        string calldata loanId,
        string calldata documentId,
        string calldata ipfsCid,
        bytes32 contentHash
    ) external onlyLenderOrAdmin {
        bytes32 key = _loanKey(loanId);
        if (loans[key].status == LoanStatus.None) revert LoanNotFound(loanId);
        if (
            bytes(documentId).length == 0 ||
            bytes(ipfsCid).length == 0 ||
            contentHash == bytes32(0)
        ) {
            revert InvalidLoanParameters();
        }

        loanDocuments[key].push(
            DocumentReference({
                documentId: documentId,
                ipfsCid: ipfsCid,
                contentHash: contentHash,
                recordedBy: msg.sender,
                timestamp: block.timestamp
            })
        );

        loanTransactions[key].push(
            TransactionRecord({
                action: "DocumentReferenced",
                actor: msg.sender,
                amount: 0,
                timestamp: block.timestamp
            })
        );

        emit DocumentReferenced(
            loanId,
            loanId,
            documentId,
            ipfsCid,
            contentHash,
            msg.sender,
            block.timestamp
        );
    }

    function getLoanDocuments(
        string calldata loanId
    ) external view returns (DocumentReference[] memory) {
        bytes32 key = _loanKey(loanId);
        if (loans[key].status == LoanStatus.None) revert LoanNotFound(loanId);
        return loanDocuments[key];
    }

    function totalLoans() external view returns (uint256) {
        return allLoanIds.length;
    }
}
