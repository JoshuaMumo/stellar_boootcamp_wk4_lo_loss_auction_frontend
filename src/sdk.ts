import {
  Account,
  BASE_FEE,
  Contract,
  Keypair,
  nativeToScVal,
  scValToNative,
  TransactionBuilder,
  rpc,
} from "@stellar/stellar-sdk";

import { CONFIG } from "./config";
import type { Auction, Bid } from "./types";

// ─── Server Instance ──────────────────────────────────────────────────────────

export const server = new rpc.Server(CONFIG.RPC_URL);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const sleep = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

// Dummy public key used for read-only simulations (no signing needed)
const DUMMY_PUBLIC_KEY =
  "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN";

// ─── Core: Submit a signed transaction and poll until confirmed ───────────────

export async function submitTx(
  operation: ReturnType<Contract["call"]>,
  keypair: Keypair
): Promise<unknown> {
  const account = await server.getAccount(keypair.publicKey());

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: CONFIG.NETWORK_PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(30)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(keypair);

  const response = await server.sendTransaction(prepared);

  if (response.status === "ERROR") {
    throw new Error(
      `Transaction rejected: ${JSON.stringify(response.errorResult)}`
    );
  }

  // give the network time to process before first poll
  await sleep(3000);

  let result = await server.getTransaction(response.hash);
  let attempts = 0;

  while (result.status === "NOT_FOUND" && attempts < 20) {
    await sleep(1500);
    result = await server.getTransaction(response.hash);
    attempts++;
  }

  if (result.status !== "SUCCESS") {
    throw new Error(`Transaction failed with status: ${result.status}`);
  }

  const successResult = result as rpc.Api.GetSuccessfulTransactionResponse;
  return scValToNative(successResult.returnValue!);
}

// ─── Core: Simulate a read-only contract call (no signing) ───────────────────

export async function readContract(
  method: string,
  args: ReturnType<typeof nativeToScVal>[] = []
): Promise<unknown> {
  const contract = new Contract(CONFIG.CONTRACT_ADDRESS);
  const dummyAccount = new Account(DUMMY_PUBLIC_KEY, "0");

  const tx = new TransactionBuilder(dummyAccount, {
    fee: BASE_FEE,
    networkPassphrase: CONFIG.NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const result = await server.simulateTransaction(tx);

  if (rpc.Api.isSimulationError(result)) {
    throw new Error(`Simulation failed: ${result.error}`);
  }

  const successResult = result as rpc.Api.SimulateTransactionSuccessResponse;
  return scValToNative(successResult.result!.retval);
}

// ─── Token: Approve the contract to spend tokens ─────────────────────────────

export async function approveTokenSpend(
  keypair: Keypair,
  amount: bigint
): Promise<void> {
  const tokenContract = new Contract(CONFIG.TOKEN_ADDRESS);
  const ledger = await server.getLatestLedger();
  const expirationLedger = ledger.sequence + 1000;

  const account = await server.getAccount(keypair.publicKey());

  const op = tokenContract.call(
    "approve",
    nativeToScVal(keypair.publicKey(), { type: "address" }),
    nativeToScVal(CONFIG.CONTRACT_ADDRESS, { type: "address" }),
    nativeToScVal(amount, { type: "i128" }),
    nativeToScVal(expirationLedger, { type: "u32" })
  );

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: CONFIG.NETWORK_PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(30)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(keypair);

  const response = await server.sendTransaction(prepared);

  if (response.status === "ERROR") {
    throw new Error("Token approval failed");
  }

  // wait for approval to confirm
  await sleep(3000);
  let result = await server.getTransaction(response.hash);
  let attempts = 0;
  while (result.status === "NOT_FOUND" && attempts < 20) {
    await sleep(1500);
    result = await server.getTransaction(response.hash);
    attempts++;
  }
}

// ─── Contract Functions ───────────────────────────────────────────────────────

/**
 * create_auction — list a new item for auction
 * Returns the new auction_id (bigint)
 */
export async function createAuction(
  keypair: Keypair,
  itemName: string,
  durationSeconds: number
): Promise<bigint> {
  const contract = new Contract(CONFIG.CONTRACT_ADDRESS);

  const op = contract.call(
    "create_auction",
    nativeToScVal(keypair.publicKey(), { type: "address" }),
    nativeToScVal(itemName, { type: "string" }),
    nativeToScVal(BigInt(durationSeconds), { type: "u64" })
  );

  return (await submitTx(op, keypair)) as bigint;
}

/**
 * place_bids — bid on an active auction.
 * Automatically approves token spend before submitting the bid.
 */
export async function placeBid(
  keypair: Keypair,
  auctionId: bigint,
  amount: bigint
): Promise<void> {
  // approve first so the contract can pull tokens from the bidder
  await approveTokenSpend(keypair, amount);

  const contract = new Contract(CONFIG.CONTRACT_ADDRESS);

  const op = contract.call(
    "place_bids",
    nativeToScVal(auctionId, { type: "u64" }),
    nativeToScVal(keypair.publicKey(), { type: "address" }),
    nativeToScVal(amount, { type: "i128" })
  );

  await submitTx(op, keypair);
}

/**
 * finalize_bid — settle an ended auction, paying the seller
 */
export async function finalizeAuction(
  keypair: Keypair,
  auctionId: bigint
): Promise<void> {
  const contract = new Contract(CONFIG.CONTRACT_ADDRESS);

  const op = contract.call(
    "finalize_bid",
    nativeToScVal(auctionId, { type: "u64" })
  );

  await submitTx(op, keypair);
}

/**
 * get_auction — read a single auction by ID
 */
export async function getAuction(auctionId: bigint): Promise<Auction> {
  return (await readContract("get_auction", [
    nativeToScVal(auctionId, { type: "u64" }),
  ])) as Auction;
}

/**
 * get_auction_count — total number of auctions ever created
 */
export async function getAuctionCount(): Promise<bigint> {
  return (await readContract("get_auction_count")) as bigint;
}

/**
 * get_highest_bidder — returns the current highest bid amount for an auction
 */
export async function getHighestBid(auctionId: bigint): Promise<bigint> {
  return (await readContract("get_highest_bidder", [
    nativeToScVal(auctionId, { type: "u64" }),
  ])) as bigint;
}

/**
 * get_bid_history — full ordered list of all bids on an auction
 */
export async function getBidHistory(auctionId: bigint): Promise<Bid[]> {
  return (await readContract("get_bid_history", [
    nativeToScVal(auctionId, { type: "u64" }),
  ])) as Bid[];
}

/**
 * getAllAuctions — convenience: fetches every auction from 1 to count
 */
export async function getAllAuctions(): Promise<Auction[]> {
  const count = await getAuctionCount();
  const auctions: Auction[] = [];
  for (let i = 1n; i <= count; i++) {
    try {
      auctions.push(await getAuction(i));
    } catch {
      // skip missing entries silently
    }
  }
  return auctions;
}
