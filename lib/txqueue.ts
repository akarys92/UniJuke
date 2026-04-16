import { createPublicClient, http, formatUnits } from "viem";
import { mainnet } from "viem/chains";
import { UNI_TOKEN_ADDRESS, UNI_DECIMALS } from "./contracts";
import {
  getSongRequest,
  markRequestPaid,
  confirmSongPosition,
  getSession,
} from "./queue";
import { priceToWei } from "./pricing";
import { kv } from "./kv";

const KV_KEY = "pending-txs";

export interface PendingTx {
  requestId: string;
  txHash: string;
  submittedAt: number;
}

const client = createPublicClient({
  chain: mainnet,
  transport: http(process.env.ETH_RPC_URL || "https://cloudflare-eth.com"),
});

/** Add a tx to the pending queue. */
export function addPendingTx(tx: PendingTx): void {
  kv.update<PendingTx[]>(KV_KEY, (current) => {
    const list = current ?? [];
    // Avoid duplicates
    if (list.some((t) => t.txHash === tx.txHash)) return list;
    return [...list, tx];
  });
}

/** Get all pending txs. */
export async function getPendingTxs(): Promise<PendingTx[]> {
  return (await kv.get<PendingTx[]>(KV_KEY)) ?? [];
}

/** Remove a tx from the pending queue. */
function removePendingTx(txHash: string): void {
  kv.update<PendingTx[]>(KV_KEY, (current) => {
    const list = current ?? [];
    return list.filter((t) => t.txHash !== txHash);
  });
}

const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** Check all pending txs and verify any that have landed. */
export async function checkPendingTxs(): Promise<number> {
  const pending = await getPendingTxs();
  if (pending.length === 0) return 0;

  let verified = 0;

  for (const tx of pending) {
    // Expire after 10 minutes
    if (Date.now() - tx.submittedAt > 600_000) {
      removePendingTx(tx.txHash);
      continue;
    }

    try {
      const songRequest = await getSongRequest(tx.requestId);
      if (!songRequest) {
        removePendingTx(tx.txHash);
        continue;
      }
      if (songRequest.paid) {
        removePendingTx(tx.txHash);
        verified++;
        continue;
      }

      let receipt;
      try {
        receipt = await client.getTransactionReceipt({
          hash: tx.txHash as `0x${string}`,
        });
      } catch {
        // Not mined yet — skip, will retry next cycle
        continue;
      }

      if (receipt.status !== "success") {
        console.log(`Tx ${tx.txHash} reverted on-chain`);
        removePendingTx(tx.txHash);
        continue;
      }

      // Parse UNI Transfer events
      const transfers = receipt.logs
        .filter(
          (log) =>
            log.address.toLowerCase() === UNI_TOKEN_ADDRESS.toLowerCase() &&
            log.topics[0] === TRANSFER_TOPIC
        )
        .map((log) => {
          try {
            return {
              to: `0x${log.topics[2]?.slice(26)}`.toLowerCase(),
              value: BigInt(log.data),
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      const session = await getSession(songRequest.sessionId);
      if (!session) {
        console.log(`Session ${songRequest.sessionId} not found for tx ${tx.txHash}`);
        removePendingTx(tx.txHash);
        continue;
      }

      const totalWei = priceToWei(songRequest.priceUni);
      const houseTransfer = transfers.find(
        (t) => t?.to === session.houseWallet.toLowerCase()
      );

      if (!houseTransfer) {
        console.log(
          `Tx ${tx.txHash}: no transfer to house wallet ${session.houseWallet}. Found: ${transfers.map((t) => t?.to).join(", ")}`
        );
        removePendingTx(tx.txHash);
        continue;
      }

      const tolerance = totalWei / 100n;
      if (houseTransfer.value < totalWei - tolerance) {
        console.log(
          `Tx ${tx.txHash}: insufficient amount. Expected ${formatUnits(totalWei, UNI_DECIMALS)}, got ${formatUnits(houseTransfer.value, UNI_DECIMALS)}`
        );
        removePendingTx(tx.txHash);
        continue;
      }

      // Verified! Mark paid and confirm queue position
      await markRequestPaid(tx.requestId, tx.txHash);
      await confirmSongPosition(
        songRequest.sessionId,
        songRequest.itemId,
        songRequest.position
      );

      console.log(`Tx ${tx.txHash} verified for request ${tx.requestId}`);
      removePendingTx(tx.txHash);
      verified++;
    } catch (err) {
      console.error(`Error checking tx ${tx.txHash}:`, err);
    }
  }

  return verified;
}
