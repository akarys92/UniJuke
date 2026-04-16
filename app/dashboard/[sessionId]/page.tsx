"use client";

import { useState, useCallback, useEffect } from "react";
import { useParams } from "next/navigation";
import NowPlaying from "@/components/NowPlaying";
import SongSelectorModal from "@/components/SongSelectorModal";
import QueueDisplay from "@/components/QueueDisplay";
import QRPaymentModal from "@/components/QRPaymentModal";

interface SelectedTrack {
  uri: string;
  name: string;
  artists: Array<{ name: string }>;
  album: {
    images: Array<{ url: string }>;
  };
}

interface QueueItem {
  id: string;
  trackUri: string;
  trackName: string;
  artist: string;
  albumArt: string;
  source: "auto" | "user" | "pending";
}

const DEFAULT_PLAYLIST = "spotify:playlist:37i9dQZF1DXcBWIGoYBM5M";

export default function DashboardPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [initialized, setInitialized] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [showSongPicker, setShowSongPicker] = useState(false);
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);

  const [paymentRequest, setPaymentRequest] = useState<{
    requestId: string;
    trackName: string;
    artist: string;
    priceUni: number;
  } | null>(null);

  useEffect(() => {
    if (initialized) return;
    setInitialized(true);
    fetch("/api/spotify/playback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        action: "start-playlist",
        uri: DEFAULT_PLAYLIST,
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json();
          setDeviceError(data.error);
        }
      })
      .catch(() => {});
  }, [sessionId, initialized]);

  const handleSelectTrack = useCallback(
    async (track: SelectedTrack) => {
      setShowSongPicker(false);
      try {
        const res = await fetch("/api/queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            action: "add-pending",
            trackUri: track.uri,
            trackName: track.name,
            artist: track.artists.map((a) => a.name).join(", "),
            albumArt: track.album.images[0]?.url ?? "",
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setPendingItemId(data.itemId);
        }
      } catch (err) {
        console.error("Add pending error:", err);
      }
    },
    [sessionId]
  );

  const handleCheckout = useCallback(
    async (item: QueueItem, position: number, priceUni: number) => {
      try {
        const res = await fetch("/api/request", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            itemId: item.id,
            trackUri: item.trackUri,
            trackName: item.trackName,
            artist: item.artist,
            albumArt: item.albumArt,
            position,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          setPaymentRequest({
            requestId: data.requestId,
            trackName: item.trackName,
            artist: item.artist,
            priceUni: data.price.total,
          });
        }
      } catch (err) {
        console.error("Checkout error:", err);
      }
    },
    [sessionId]
  );

  const handleCancelPending = useCallback(
    async (itemId: string) => {
      try {
        await fetch("/api/queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            action: "remove-pending",
            itemId,
          }),
        });
        if (itemId === pendingItemId) {
          setPendingItemId(null);
        }
      } catch (err) {
        console.error("Cancel pending error:", err);
      }
    },
    [sessionId, pendingItemId]
  );

  const handlePaid = useCallback(() => {
    setPendingItemId(null);
    setTimeout(() => setPaymentRequest(null), 3000);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-surface px-6 py-3 flex items-center justify-between">
        <h1 className="text-xl font-semibold text-accent">Juke-UNI</h1>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted bg-background px-3 py-1.5 rounded-full border border-border font-mono">
            {sessionId.slice(0, 6)}...{sessionId.slice(-4)}
          </span>
          <a
            href="/"
            className="text-sm px-4 py-1.5 bg-background hover:bg-border text-muted rounded-full border border-border transition-colors"
          >
            Disconnect
          </a>
        </div>
      </header>

      {/* Device Error Banner */}
      {deviceError && (
        <div className="mx-6 mt-4 p-4 bg-[#fff8e6] border border-[#f5d565] rounded-2xl flex items-center justify-between">
          <p className="text-sm text-[#7a6520]">{deviceError}</p>
          <button
            onClick={() => {
              setDeviceError(null);
              setInitialized(false);
            }}
            className="px-4 py-1.5 bg-[#f5d565] hover:bg-[#ecc94b] text-[#7a6520] rounded-full text-sm font-medium transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Layout */}
      <div className="flex flex-col lg:flex-row gap-4 p-4 max-w-7xl mx-auto">
        {/* Left: Now Playing */}
        <div className="lg:w-[340px] shrink-0">
          <NowPlaying sessionId={sessionId} />
        </div>

        {/* Center: Add Song + Instructions */}
        <div className="flex-1 min-w-0 flex flex-col items-center gap-4 pt-4">
          <button
            onClick={() => setShowSongPicker(true)}
            className="px-8 py-4 bg-accent hover:bg-accent-dark text-white rounded-2xl font-semibold text-lg transition-colors shadow-sm"
          >
            + Add a Song
          </button>
          {pendingItemId && (
            <div className="bg-accent-light border border-accent/20 rounded-2xl p-3 text-center max-w-sm">
              <p className="text-accent-dark text-sm">
                Drag your song up in the queue to skip ahead, then hit{" "}
                <strong>Lock In</strong>.
              </p>
            </div>
          )}
        </div>

        {/* Right: Queue */}
        <div className="lg:w-[360px] shrink-0">
          <QueueDisplay
            sessionId={sessionId}
            onCheckout={handleCheckout}
            onCancelPending={handleCancelPending}
          />
        </div>
      </div>

      {/* Song Selector Modal */}
      {showSongPicker && (
        <SongSelectorModal
          sessionId={sessionId}
          onSelect={handleSelectTrack}
          onClose={() => setShowSongPicker(false)}
        />
      )}

      {/* QR Payment Modal */}
      {paymentRequest && (
        <QRPaymentModal
          requestId={paymentRequest.requestId}
          trackName={paymentRequest.trackName}
          artist={paymentRequest.artist}
          priceUni={paymentRequest.priceUni}
          onClose={() => setPaymentRequest(null)}
          onPaid={handlePaid}
        />
      )}
    </div>
  );
}
