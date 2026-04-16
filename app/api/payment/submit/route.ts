import { NextRequest, NextResponse } from "next/server";
import { getSongRequest } from "@/lib/queue";
import { addPendingTx } from "@/lib/txqueue";

/**
 * POST: Register a submitted transaction hash for background verification.
 * The phone calls this right after the wallet confirms the tx.
 */
export async function POST(request: NextRequest) {
  const { requestId, txHash } = await request.json();

  if (!requestId || !txHash) {
    return NextResponse.json(
      { error: "Missing requestId or txHash" },
      { status: 400 }
    );
  }

  const songRequest = await getSongRequest(requestId);
  if (!songRequest) {
    return NextResponse.json(
      { error: "Request not found or expired" },
      { status: 404 }
    );
  }

  if (songRequest.paid) {
    return NextResponse.json({ success: true, alreadyPaid: true });
  }

  addPendingTx({ requestId, txHash, submittedAt: Date.now() });

  return NextResponse.json({ success: true, status: "pending" });
}
