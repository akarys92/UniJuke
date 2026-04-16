"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import WalletProvider from "@/components/providers/WalletProvider";
import PaymentForm from "@/components/PaymentForm";

interface SongRequest {
  id: string;
  sessionId: string;
  trackName: string;
  artist: string;
  albumArt: string;
  priceUni: number;
  paid: boolean;
}

interface SessionInfo {
  houseWallet: string;
}

export default function PayPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const [songRequest, setSongRequest] = useState<SongRequest | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const reqRes = await fetch(`/api/request?id=${requestId}`);
        if (!reqRes.ok) {
          setError("Request not found or expired");
          return;
        }
        const reqData = await reqRes.json();
        setSongRequest(reqData);

        const sesRes = await fetch(`/api/session?id=${reqData.sessionId}`);
        if (sesRes.ok) {
          setSession(await sesRes.json());
        }
      } catch {
        setError("Failed to load payment details");
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [requestId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="animate-spin w-8 h-8 border-2 border-accent border-t-transparent rounded-full" />
      </div>
    );
  }

  if (error || !songRequest || !session) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background p-6">
        <h2 className="text-xl font-semibold text-error mb-2">
          {error || "Something went wrong"}
        </h2>
        <p className="text-muted text-sm">
          This payment link may have expired. Please scan a new QR code.
        </p>
      </div>
    );
  }

  if (songRequest.paid) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background p-6">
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
        <h2 className="text-xl font-semibold text-foreground mb-1">
          Already Paid!
        </h2>
        <p className="text-muted text-sm">
          {songRequest.trackName} is already in the queue.
        </p>
      </div>
    );
  }

  return (
    <WalletProvider>
      <PaymentForm
        requestId={requestId}
        trackName={songRequest.trackName}
        artist={songRequest.artist}
        albumArt={songRequest.albumArt}
        priceUni={songRequest.priceUni}
        houseWallet={session.houseWallet}
      />
    </WalletProvider>
  );
}
