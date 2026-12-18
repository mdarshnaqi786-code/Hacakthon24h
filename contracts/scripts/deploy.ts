import { ethers, network } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`Deploying FinTrustLoan to ${network.name} (chainId=${network.config.chainId ?? 31337}) with account ${deployer.address}`);

  const FinTrustLoan = await ethers.getContractFactory("FinTrustLoan");
  const contract = await FinTrustLoan.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const deployTx = contract.deploymentTransaction();

  const extraLenders = (process.env.LENDER_ADDRESSES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const lender of extraLenders) {
    const tx = await contract.setLenderAuthorization(lender, true);
    await tx.wait();
    console.log(`Authorized lender wallet: ${lender}`);
  }

  console.log("FinTrustLoan deployed successfully:");
  console.log(`  Contract Address: ${address}`);
  if (deployTx) {
    console.log(`  Deployment Tx:    ${deployTx.hash}`);
  }
  console.log("\nAdd these values to backend/.env (with your local Hardhat RPC account key):");
  console.log(`  BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545`);
  console.log(`  LOAN_CONTRACT_ADDRESS=${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
