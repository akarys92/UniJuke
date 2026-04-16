"use client";

import { useState } from "react";

export default function Home() {
  const [houseWallet, setHouseWallet] = useState("");
  const [error, setError] = useState("");

  const handleConnect = () => {
    if (!houseWallet.match(/^0x[a-fA-F0-9]{40}$/)) {
      setError("Please enter a valid Ethereum address");
      return;
    }
    window.location.href = `/api/spotify/auth?wallet=${encodeURIComponent(houseWallet)}`;
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-background p-8">
      <div className="max-w-[420px] w-full text-center">
        <h1 className="text-4xl font-semibold mb-1 text-foreground">
          Juke-UNI
        </h1>
        <p className="text-muted text-base mb-10">
          The crypto-powered jukebox
        </p>

        <div className="bg-surface rounded-2xl p-5 border border-border shadow-sm">
          <div className="mb-5 text-left">
            <label className="text-sm text-muted mb-1.5 block">
              House wallet
            </label>
            <div className="relative">
              <input
                type="text"
                value={houseWallet}
                onChange={(e) => {
                  setHouseWallet(e.target.value);
                  setError("");
                }}
                placeholder="0x..."
                className="w-full px-4 py-3 bg-background text-foreground rounded-2xl border border-border focus:border-accent focus:outline-none text-base"
              />
            </div>
            <p className="text-xs text-muted mt-1.5">
              Receives 50% of all song request payments
            </p>
            {error && (
              <p className="text-xs text-error mt-1">{error}</p>
            )}
          </div>

          <button
            onClick={handleConnect}
            className="w-full py-4 bg-accent hover:bg-accent-dark text-white rounded-2xl font-semibold text-base transition-colors"
          >
            Connect Spotify
          </button>
        </div>

        <p className="text-muted text-xs mt-6">
          Powered by Spotify &middot; Uniswap
        </p>
      </div>
    </div>
  );
}
