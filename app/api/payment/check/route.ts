import { NextResponse } from "next/server";
import { checkPendingTxs } from "@/lib/txqueue";

/**
 * POST: Run a check cycle on all pending transactions.
 * Called periodically by the iPad or any polling client.
 */
export async function POST() {
  const verified = await checkPendingTxs();
  return NextResponse.json({ verified });
}
