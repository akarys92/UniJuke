"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

interface QRPaymentModalProps {
  requestId: string;
  trackName: string;
  artist: string;
  priceUni: number;
  onClose: () => void;
  onPaid: () => void;
}

export default function QRPaymentModal({
  requestId,
  trackName,
  artist,
  priceUni,
  onClose,
  onPaid,
}: QRPaymentModalProps) {
  const [status, setStatus] = useState<"waiting" | "paid" | "expired">(
    "waiting"
  );

  const payUrl = `${window.location.origin}/pay/${requestId}`;

  useEffect(() => {
    const checkPayment = async () => {
      try {
        // Trigger server-side tx verification cycle
        await fetch("/api/payment/check", { method: "POST" }).catch(() => {});

        const res = await fetch(`/api/request?id=${requestId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.paid) {
            setStatus("paid");
            onPaid();
          }
        } else if (res.status === 404) {
          setStatus("expired");
        }
      } catch (err) {
        console.error("Payment check error:", err);
      }
    };

    const interval = setInterval(checkPayment, 2000);
    return () => clearInterval(interval);
  }, [requestId, onPaid]);

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-3xl p-8 max-w-sm w-full text-center border border-border shadow-xl">
        {status === "waiting" && (
          <>
            <h3 className="text-xl font-semibold text-foreground mb-1">
              Scan to Pay
            </h3>
            <p className="text-foreground text-sm truncate">{trackName}</p>
            <p className="text-muted text-xs mb-6">{artist}</p>

            <div className="bg-white rounded-2xl p-5 inline-block mb-6 border border-border">
              <QRCodeSVG value={payUrl} size={180} />
            </div>

            <div className="mb-6">
              <span className="text-3xl font-bold text-accent">
                {priceUni.toFixed(4)}
              </span>
              <span className="text-accent text-lg ml-1">UNI</span>
            </div>

            <a
              href={payUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:text-accent-dark text-xs underline mb-6 inline-block"
            >
              {payUrl}
            </a>

            <button
              onClick={onClose}
              className="w-full py-3 bg-background hover:bg-border text-foreground rounded-2xl font-medium text-sm transition-colors border border-border"
            >
              Cancel
            </button>
          </>
        )}

        {status === "paid" && (
          <div className="py-8">
            <div className="w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-xl font-semibold text-foreground mb-1">
              Song Added!
            </h3>
            <p className="text-muted text-sm">{trackName} is in the queue</p>
          </div>
        )}

        {status === "expired" && (
          <div className="py-8">
            <h3 className="text-xl font-semibold text-error mb-2">
              Request Expired
            </h3>
            <p className="text-muted text-sm mb-6">Please try again</p>
            <button
              onClick={onClose}
              className="w-full py-3 bg-background hover:bg-border text-foreground rounded-2xl font-medium text-sm transition-colors border border-border"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
