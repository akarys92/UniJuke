"use client";

import { useState } from "react";
import { useAccount, useConnect, useWriteContract } from "wagmi";
import { injected } from "wagmi/connectors";
import { UNI_TOKEN_ADDRESS, ERC20_ABI } from "@/lib/contracts";
import { priceToWei } from "@/lib/pricing";

interface PaymentFormProps {
  requestId: string;
  trackName: string;
  artist: string;
  albumArt: string;
  priceUni: number;
  houseWallet: string;
}

type PaymentStep =
  | "connect"
  | "ready"
  | "paying"
  | "confirming"
  | "done"
  | "error";

export default function PaymentForm({
  requestId,
  trackName,
  artist,
  albumArt,
  priceUni,
  houseWallet,
}: PaymentFormProps) {
  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const { writeContractAsync } = useWriteContract();

  const [step, setStep] = useState<PaymentStep>(
    isConnected ? "ready" : "connect"
  );
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const totalWei = priceToWei(priceUni);

  const handleConnect = () => {
    connect({ connector: injected() });
    setStep("ready");
  };

  const pollRequestStatus = async (): Promise<void> => {
    for (let attempt = 0; attempt < 60; attempt++) {
      // Trigger the server-side check cycle
      await fetch("/api/payment/check", { method: "POST" }).catch(() => {});

      // Check if the request is now paid
      const res = await fetch(`/api/request?id=${requestId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.paid) return;
      }

      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new Error("Transaction not confirmed after 3 minutes");
  };

  const handlePay = async () => {
    try {
      setError(null);
      setStep("paying");

      const tx = await writeContractAsync({
        address: UNI_TOKEN_ADDRESS,
        abi: ERC20_ABI,
        functionName: "transfer",
        args: [houseWallet as `0x${string}`, totalWei],
      });

      setTxHash(tx);
      setStep("confirming");

      // Register tx with the server for background verification
      await fetch("/api/payment/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, txHash: tx }),
      });

      // Poll until the server marks the request as paid
      await pollRequestStatus();
      setStep("done");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Payment failed");
      setStep("error");
    }
  };

  return (
    <div className="flex flex-col items-center min-h-screen bg-background p-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-2 mt-4">
          <h1 className="text-xl font-semibold text-accent">Juke-UNI</h1>
        </div>

        <div className="text-center mb-6 mt-6">
          {albumArt && (
            <img
              src={albumArt}
              alt={trackName}
              className="w-28 h-28 rounded-2xl mx-auto mb-4 shadow-md border border-border"
            />
          )}
          <h2 className="text-lg font-semibold text-foreground">{trackName}</h2>
          <p className="text-muted text-sm">{artist}</p>
        </div>

        <div className="bg-surface rounded-2xl p-4 mb-6 border border-border">
          <div className="flex justify-between text-sm text-muted">
            <span>To venue (50%)</span>
            <span>{(priceUni / 2).toFixed(4)} UNI</span>
          </div>
          <div className="flex justify-between text-sm text-muted mt-1">
            <span>Burned via TokenJar (50%)</span>
            <span>{(priceUni / 2).toFixed(4)} UNI</span>
          </div>
          <div className="border-t border-border mt-3 pt-3 flex justify-between font-semibold">
            <span className="text-foreground">Total</span>
            <span className="text-accent">{priceUni.toFixed(4)} UNI</span>
          </div>
        </div>

        {step === "connect" && (
          <button
            onClick={handleConnect}
            className="w-full py-4 bg-accent hover:bg-accent-dark text-white rounded-2xl font-semibold text-lg transition-colors"
          >
            Connect Wallet
          </button>
        )}

        {step === "ready" && (
          <>
            {address && (
              <p className="text-xs text-muted text-center mb-3">
                {address.slice(0, 6)}...{address.slice(-4)}
              </p>
            )}
            <button
              onClick={handlePay}
              className="w-full py-4 bg-accent hover:bg-accent-dark text-white rounded-2xl font-semibold text-lg transition-colors"
            >
              Pay {priceUni.toFixed(4)} UNI
            </button>
          </>
        )}

        {step === "paying" && (
          <div className="text-center py-6">
            <div className="animate-spin w-8 h-8 border-2 border-accent border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-muted">Confirm in your wallet...</p>
          </div>
        )}

        {step === "confirming" && (
          <div className="text-center py-6">
            <div className="animate-spin w-8 h-8 border-2 border-accent border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-foreground font-medium">Transaction submitted</p>
            <p className="text-muted text-sm mt-1">
              Waiting for on-chain confirmation...
            </p>
            {txHash && (
              <a
                href={`https://etherscan.io/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent text-xs mt-3 inline-block"
              >
                View on Etherscan
              </a>
            )}
          </div>
        )}

        {step === "done" && (
          <div className="text-center py-8">
            <div className="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-8 h-8 text-success"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2.5}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-foreground mb-1">
              Song Added!
            </h3>
            <p className="text-muted text-sm">
              {trackName} has been added to the queue
            </p>
            {txHash && (
              <a
                href={`https://etherscan.io/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:text-accent-dark text-xs mt-4 inline-block"
              >
                View on Etherscan
              </a>
            )}
          </div>
        )}

        {step === "error" && (
          <div className="text-center py-6">
            <p className="text-error mb-4 text-sm">{error}</p>
            <button
              onClick={() => setStep("ready")}
              className="w-full py-3 bg-surface hover:bg-background text-foreground rounded-2xl font-semibold transition-colors border border-border"
            >
              Try Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
