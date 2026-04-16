import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, http, formatUnits } from "viem";
import { mainnet } from "viem/chains";
import { UNI_TOKEN_ADDRESS, UNI_DECIMALS } from "@/lib/contracts";
import {
  getSongRequest,
  markRequestPaid,
  confirmSongPosition,
  getSession,
} from "@/lib/queue";
import { priceToWei } from "@/lib/pricing";

const client = createPublicClient({
  chain: mainnet,
  transport: http(
    process.env.ETH_RPC_URL || "https://cloudflare-eth.com"
  ),
});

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

  try {
    // Try to get the receipt — may not be mined yet
    let receipt;
    try {
      receipt = await client.getTransactionReceipt({
        hash: txHash as `0x${string}`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`Receipt not available for ${txHash}: ${msg}`);
      // Receipt not found = tx not mined yet, tell client to retry
      return NextResponse.json(
        { error: "Transaction not yet mined" },
        { status: 202 }
      );
    }

    console.log(`Tx ${txHash} status: ${receipt.status}, logs: ${receipt.logs.length}`);

    if (receipt.status !== "success") {
      return NextResponse.json(
        { error: "Transaction failed on-chain" },
        { status: 400 }
      );
    }

    // Parse Transfer events from the UNI token contract
    const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    const transfers = receipt.logs
      .filter(
        (log) =>
          log.address.toLowerCase() === UNI_TOKEN_ADDRESS.toLowerCase() &&
          log.topics[0] === transferTopic
      )
      .map((log) => {
        try {
          return {
            from: `0x${log.topics[1]?.slice(26)}`.toLowerCase(),
            to: `0x${log.topics[2]?.slice(26)}`.toLowerCase(),
            value: BigInt(log.data),
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean);

    console.log(`Found ${transfers.length} UNI transfers:`, transfers.map(t => ({
      to: t?.to,
      value: t ? formatUnits(t.value, UNI_DECIMALS) : '?',
    })));

    const session = await getSession(songRequest.sessionId);
    if (!session) {
      return NextResponse.json(
        { error: "Session not found" },
        { status: 404 }
      );
    }

    const totalWei = priceToWei(songRequest.priceUni);

    console.log(`Expecting transfer to ${session.houseWallet.toLowerCase()} of ${formatUnits(totalWei, UNI_DECIMALS)} UNI`);

    // Verify single transfer to house wallet for the full amount
    const houseTransfer = transfers.find(
      (t) => t?.to === session.houseWallet.toLowerCase()
    );

    if (!houseTransfer) {
      return NextResponse.json(
        {
          error: "Missing transfer to house wallet",
          details: `Expected transfer to ${session.houseWallet}. Found transfers to: ${transfers.map(t => t?.to).join(", ") || "none"}`,
        },
        { status: 400 }
      );
    }

    const tolerance = totalWei / 100n; // 1% tolerance
    if (houseTransfer.value < totalWei - tolerance) {
      return NextResponse.json(
        {
          error: "Insufficient payment amount",
          expected: formatUnits(totalWei, UNI_DECIMALS),
          received: formatUnits(houseTransfer.value, UNI_DECIMALS),
        },
        { status: 400 }
      );
    }

    // Payment verified — confirm the song's position in the queue
    await markRequestPaid(requestId, txHash);

    const queue = await confirmSongPosition(
      songRequest.sessionId,
      songRequest.itemId,
      songRequest.position
    );

    return NextResponse.json({
      success: true,
      queue,
    });
  } catch (error) {
    console.error("Payment verification error:", error);
    return NextResponse.json(
      { error: "Verification failed" },
      { status: 500 }
    );
  }
}
