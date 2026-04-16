"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import Image from "next/image";

interface PlaybackState {
  is_playing: boolean;
  item?: {
    uri: string;
    name: string;
    artists: Array<{ name: string }>;
    album: {
      name: string;
      images: Array<{ url: string; width: number }>;
    };
    duration_ms: number;
  };
  progress_ms?: number;
}

export default function NowPlaying({ sessionId }: { sessionId: string }) {
  const [playback, setPlayback] = useState<PlaybackState | null>(null);
  const currentTrackUri = useRef<string | null>(null);
  const advancedFor = useRef<string | null>(null);
  const advancing = useRef(false);

  const advanceQueue = useCallback(
    async (finishedUri: string) => {
      if (advancing.current) return;
      if (advancedFor.current === finishedUri) return; // Already advanced for this track
      advancing.current = true;
      advancedFor.current = finishedUri;
      try {
        const res = await fetch("/api/spotify/playback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, action: "advance" }),
        });
        if (res.ok) {
          const data = await res.json();
          console.log("Advanced queue:", data);
          // Clear the tracked URI so the next poll picks up whatever is now
          // playing as the new baseline — prevents a cascade of advances.
          currentTrackUri.current = null;
        }
      } catch (err) {
        console.error("Advance error:", err);
        advancedFor.current = null; // Allow retry
      } finally {
        advancing.current = false;
      }
    },
    [sessionId]
  );

  useEffect(() => {
    const fetchPlayback = async () => {
      try {
        const res = await fetch(
          `/api/spotify/playback?sessionId=${sessionId}`
        );
        if (!res.ok) return;
        const data: PlaybackState = await res.json();
        setPlayback(data);

        const newUri = data.item?.uri ?? null;
        const prevUri = currentTrackUri.current;

        if (newUri) {
          currentTrackUri.current = newUri;
        }

        // Track changed — the previous song finished, advance our queue
        if (prevUri && newUri && newUri !== prevUri) {
          advanceQueue(prevUri);
        }
      } catch (err) {
        console.error("Playback fetch error:", err);
      }
    };

    fetchPlayback();
    const interval = setInterval(fetchPlayback, 2000);
    return () => clearInterval(interval);
  }, [sessionId, advanceQueue]);

  if (!playback?.item) {
    return (
      <div className="bg-surface rounded-2xl border border-border p-6 flex flex-col items-center justify-center">
        <div className="w-full aspect-square bg-background rounded-xl flex items-center justify-center max-w-[240px]">
          <span className="text-4xl text-muted">♪</span>
        </div>
        <p className="mt-4 text-muted text-sm">Nothing playing</p>
      </div>
    );
  }

  const track = playback.item;
  const albumArt = track.album.images[0]?.url;
  const progress = playback.progress_ms ?? 0;
  const duration = track.duration_ms;
  const progressPercent = duration > 0 ? (progress / duration) * 100 : 0;

  return (
    <div className="bg-surface rounded-2xl border border-border p-5">
      {albumArt && (
        <Image
          src={albumArt}
          alt={track.album.name}
          width={300}
          height={300}
          className="rounded-xl w-full aspect-square object-cover"
          unoptimized
          loading="eager"
        />
      )}
      <div className="mt-4">
        <h2 className="text-lg font-semibold text-foreground truncate">
          {track.name}
        </h2>
        <p className="text-sm text-muted mt-0.5">
          {track.artists.map((a) => a.name).join(", ")}
        </p>
      </div>
      <div className="w-full mt-3 bg-background rounded-full h-1">
        <div
          className="bg-accent h-1 rounded-full transition-all duration-1000"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <div className="flex justify-between w-full mt-1 text-[11px] text-muted">
        <span>{formatTime(progress)}</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}

function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}
