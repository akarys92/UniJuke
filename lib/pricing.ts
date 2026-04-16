import { parseUnits } from "viem";
import { UNI_DECIMALS } from "./contracts";

const BASE_PRICE = 0.01; // UNI
const SKIP_FEE = 0.005; // UNI per song skipped

export function calculatePrice(
  queueLength: number,
  insertPosition: number
): { total: number; base: number; skipFee: number; skipped: number } {
  const skipped = Math.max(0, queueLength - insertPosition);
  const skipFee = skipped * SKIP_FEE;
  const total = BASE_PRICE + skipFee;
  return { total, base: BASE_PRICE, skipFee, skipped };
}

export function priceToWei(uniAmount: number): bigint {
  // Use string with fixed precision to avoid floating point issues
  const fixedAmount = uniAmount.toFixed(6);
  return parseUnits(fixedAmount, UNI_DECIMALS);
}

export function splitPayment(totalWei: bigint): {
  houseAmount: bigint;
  jarAmount: bigint;
} {
  const houseAmount = totalWei / 2n;
  const jarAmount = totalWei - houseAmount; // remainder goes to jar
  return { houseAmount, jarAmount };
}
