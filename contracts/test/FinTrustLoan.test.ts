import { expect } from "chai";
import { ethers } from "hardhat";
import { anyValue } from "@nomicfoundation/hardhat-chai-matchers/withArgs";

describe("FinTrustLoan", function () {
  async function deployFixture() {
    const [admin, lender, borrower, stranger] = await ethers.getSigners();
    const FinTrustLoan = await ethers.getContractFactory("FinTrustLoan");
    const contract = await FinTrustLoan.deploy();
    await contract.waitForDeployment();
    await (await contract.setLenderAuthorization(lender.address, true)).wait();
    return { contract, admin, lender, borrower, stranger };
  }

  it("registers a loan with valid metadata and prevents duplicate IDs", async function () {
    const { contract, lender, borrower } = await deployFixture();

    await expect(
      contract.connect(lender).registerLoan("LOAN-1001", borrower.address, 100000, 100000, 12)
    )
      .to.emit(contract, "LoanRegistered")
      .withArgs("LOAN-1001", "LOAN-1001", borrower.address, 100000, 100000, 12);

    const record = await contract.getLoan("LOAN-1001");
    expect(record.loanId).to.equal("LOAN-1001");
    expect(record.borrower).to.equal(borrower.address);
    expect(record.approvedAmount).to.equal(100000n);
    expect(record.repaymentAmount).to.equal(100000n);
    expect(record.durationMonths).to.equal(12n);
    expect(record.status).to.equal(1n); // Registered

    await expect(
      contract.connect(lender).registerLoan("LOAN-1001", borrower.address, 100000, 100000, 12)
    ).to.be.revertedWithCustomError(contract, "LoanAlreadyExists");
  });

  it("allows lender approval and simulated disbursement only once", async function () {
    const { contract, lender, borrower } = await deployFixture();

    await contract.connect(lender).registerLoan("LOAN-1002", borrower.address, 75000, 75000, 12);
    await expect(
      contract.connect(lender).approveLoan("LOAN-1002", 75000, 75000, "Verified affordability")
    )
      .to.emit(contract, "LoanApproved")
      .withArgs("LOAN-1002", "LOAN-1002", lender.address, 75000, 75000, "Verified affordability");

    await expect(contract.connect(lender).disburseLoan("LOAN-1002"))
      .to.emit(contract, "LoanDisbursed")
      .withArgs("LOAN-1002", "LOAN-1002", borrower.address, 75000, anyValue);

    const disbursed = await contract.getLoan("LOAN-1002");
    expect(disbursed.status).to.equal(4n); // Disbursed
    expect(disbursed.outstandingBalance).to.equal(75000n);

    // Duplicate disbursement must revert
    await expect(contract.connect(lender).disburseLoan("LOAN-1002"))
      .to.be.revertedWithCustomError(contract, "LoanAlreadyDisbursed");
  });

  it("tracks partial and final repayments accurately and emits LoanCompleted", async function () {
    const { contract, lender, borrower } = await deployFixture();

    await contract.connect(lender).registerLoan("LOAN-1003", borrower.address, 60000, 60000, 6);
    await contract.connect(lender).approveLoan("LOAN-1003", 60000, 60000, "Approved");
    await contract.connect(lender).disburseLoan("LOAN-1003");

    await expect(contract.connect(borrower).makeRepayment("LOAN-1003", 25000))
      .to.emit(contract, "RepaymentMade")
      .withArgs("LOAN-1003", "LOAN-1003", borrower.address, 25000, 25000, 35000, anyValue);

    const mid = await contract.getLoan("LOAN-1003");
    expect(mid.amountRepaid).to.equal(25000n);
    expect(mid.outstandingBalance).to.equal(35000n);
    expect(mid.status).to.equal(4n); // Disbursed

    await expect(contract.connect(borrower).makeRepayment("LOAN-1003", 35000))
      .to.emit(contract, "RepaymentMade")
      .withArgs("LOAN-1003", "LOAN-1003", borrower.address, 35000, 60000, 0, anyValue)
      .and.to.emit(contract, "LoanCompleted")
      .withArgs("LOAN-1003", "LOAN-1003", anyValue);

    const done = await contract.getLoan("LOAN-1003");
    expect(done.status).to.equal(5n); // Repaid
    expect(done.amountRepaid).to.equal(60000n);
    expect(done.outstandingBalance).to.equal(0n);

    const history = await contract.getLoanTransactions("LOAN-1003");
    expect(history.map((h) => h.action)).to.deep.equal([
      "LoanRegistered",
      "LoanApproved",
      "LoanDisbursed",
      "RepaymentMade",
      "RepaymentMade",
      "LoanCompleted",
    ]);
  });

  it("rejects disbursement before approval or for rejected loans", async function () {
    const { contract, lender, borrower } = await deployFixture();

    await contract.connect(lender).registerLoan("LOAN-1004", borrower.address, 50000, 50000, 12);
    await expect(contract.connect(lender).disburseLoan("LOAN-1004"))
      .to.be.revertedWithCustomError(contract, "LoanNotApproved");

    await expect(contract.connect(lender).rejectLoan("LOAN-1004", "Debt ratio exceeds threshold"))
      .to.emit(contract, "LoanRejected")
      .withArgs("LOAN-1004", "LOAN-1004", lender.address, "Debt ratio exceeds threshold");

    await expect(contract.connect(lender).disburseLoan("LOAN-1004"))
      .to.be.revertedWithCustomError(contract, "LoanNotApproved");
  });

  it("rejects repayment before disbursement and excess repayment beyond remaining balance", async function () {
    const { contract, lender, borrower } = await deployFixture();

    await contract.connect(lender).registerLoan("LOAN-1005", borrower.address, 40000, 40000, 12);
    await contract.connect(lender).approveLoan("LOAN-1005", 40000, 40000, "Approved");

    // Repayment before disbursement
    await expect(contract.connect(borrower).makeRepayment("LOAN-1005", 10000))
      .to.be.revertedWithCustomError(contract, "LoanNotDisbursed");

    await contract.connect(lender).disburseLoan("LOAN-1005");

    // Zero repayment
    await expect(contract.connect(borrower).makeRepayment("LOAN-1005", 0))
      .to.be.revertedWithCustomError(contract, "ZeroAmount");

    // Excess repayment
    await expect(contract.connect(borrower).makeRepayment("LOAN-1005", 40001))
      .to.be.revertedWithCustomError(contract, "RepaymentExceedsOutstanding");

    await contract.connect(borrower).makeRepayment("LOAN-1005", 40000);
    await expect(contract.connect(borrower).makeRepayment("LOAN-1005", 1))
      .to.be.revertedWithCustomError(contract, "LoanNotDisbursed");
  });

  it("enforces authorized roles and rejects nonexistent loan queries", async function () {
    const { contract, lender, borrower, stranger } = await deployFixture();

    await expect(
      contract.connect(stranger).registerLoan("LOAN-1006", borrower.address, 20000, 20000, 6)
    ).to.be.revertedWithCustomError(contract, "UnauthorizedLender");

    await contract.connect(lender).registerLoan("LOAN-1006", borrower.address, 20000, 20000, 6);

    await expect(
      contract.connect(borrower).approveLoan("LOAN-1006", 20000, 20000, "Self-approve attempt")
    ).to.be.revertedWithCustomError(contract, "UnauthorizedLender");

    await expect(
      contract.connect(stranger).disburseLoan("LOAN-1006")
    ).to.be.revertedWithCustomError(contract, "UnauthorizedLender");

    await contract.connect(lender).approveLoan("LOAN-1006", 20000, 20000, "Approved");
    await contract.connect(lender).disburseLoan("LOAN-1006");

    await expect(
      contract.connect(stranger).makeRepayment("LOAN-1006", 5000)
    ).to.be.revertedWithCustomError(contract, "UnauthorizedBorrower");

    await expect(contract.getLoan("MISSING-LOAN"))
      .to.be.revertedWithCustomError(contract, "LoanNotFound");

    await expect(contract.connect(lender).disburseLoan("MISSING-LOAN"))
      .to.be.revertedWithCustomError(contract, "LoanNotFound");
  });

  it("records and retrieves optional document CID/hash references with lender/admin authorization", async function () {
    const { contract, lender, borrower, stranger } = await deployFixture();
    await contract.connect(lender).registerLoan("LOAN-DOC-1", borrower.address, 50000, 50000, 12);

    const contentHash = ethers.sha256(ethers.toUtf8Bytes("encrypted-doc-hash-sample"));
    const sampleCid = "bafkreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    await expect(
      contract.connect(stranger).recordDocumentReference("LOAN-DOC-1", "DOC-1", sampleCid, contentHash)
    ).to.be.revertedWithCustomError(contract, "UnauthorizedLender");

    await expect(
      contract.connect(lender).recordDocumentReference("LOAN-DOC-1", "DOC-1", sampleCid, contentHash)
    )
      .to.emit(contract, "DocumentReferenced")
      .withArgs("LOAN-DOC-1", "LOAN-DOC-1", "DOC-1", sampleCid, contentHash, lender.address, anyValue);

    const refs = await contract.getLoanDocuments("LOAN-DOC-1");
    expect(refs.length).to.equal(1);
    expect(refs[0].documentId).to.equal("DOC-1");
    expect(refs[0].ipfsCid).to.equal(sampleCid);
    expect(refs[0].contentHash).to.equal(contentHash);
    expect(refs[0].recordedBy).to.equal(lender.address);
  });
});
