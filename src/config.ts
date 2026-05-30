import { Networks } from "@stellar/stellar-sdk";

import dotenv from 'dotenv';

dotenv.config()

// ─── Runtime Config ───────────────────────────────────────────────────────────
// All values come from environment variables set in .env
// Never hard-code contract addresses or secrets here

export const CONFIG = {
  CONTRACT_ADDRESS: process.env.CONTRACT_ADDRESS as string,
  TOKEN_ADDRESS:    process.env.TOKEN_ADDRESS    as string,
  RPC_URL:          process.env.RPC_URL          as string ||
                    "https://soroban-testnet.stellar.org",
  NETWORK_PASSPHRASE: Networks.TESTNET,
} as const;

// Validate at startup so errors are obvious
export function validateConfig(): void {
  const missing: string[] = [];
  if (!CONFIG.CONTRACT_ADDRESS ){
    missing.push("CONTRACT_ADDRESS");
  }
  if (!CONFIG.TOKEN_ADDRESS) {
    missing.push("TOKEN_ADDRESS");
  }
  if (missing.length > 0) {
    console.warn(
      `Missing env vars: ${missing.join(", ")}\n` +
      `Copy .env.example to .env and fill in your contract addresses.`
    );
  }
}
