"use client";

import { useState, useCallback, useEffect } from "react";
import Image from "next/image";

interface Track {
  id: string;
  uri: string;
  name: string;
  artists: Array<{ name: string }>;
  album: {
    name: string;
    images: Array<{ url: string }>;
  };
  duration_ms: number;
}

interface SongSelectorModalProps {
  sessionId: string;
  onSelect: (track: Track) => void;
  onClose: () => void;
}

export default function SongSelectorModal({
  sessionId,
  onSelect,
  onClose,
}: SongSelectorModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [popular, setPopular] = useState<Track[]>([]);

  useEffect(() => {
    fetch(
      `/api/spotify/search?q=${encodeURIComponent("top hits 2024")}&sessionId=${sessionId}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.tracks?.items) setPopular(data.tracks.items.slice(0, 6));
      })
      .catch(() => {});
  }, [sessionId]);

  const search = useCallback(async () => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `/api/spotify/search?q=${encodeURIComponent(query)}&sessionId=${sessionId}`
      );
      if (res.ok) {
        const data = await res.json();
        setResults(data.tracks?.items ?? []);
      }
    } catch (err) {
      console.error("Search error:", err);
    } finally {
      setLoading(false);
    }
  }, [query, sessionId]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = setTimeout(search, 400);
    return () => clearTimeout(t);
  }, [query, search]);

  const displayTracks = results.length > 0 ? results : popular;

  return (
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-surface rounded-3xl w-full max-w-[420px] max-h-[80vh] flex flex-col border border-border shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 pb-0">
          <h3 className="text-base font-semibold text-foreground">
            Select a song
          </h3>
          <button
            onClick={onClose}
            className="text-muted hover:text-foreground transition-colors p-1"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <div className="p-4">
          <div className="relative">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or artist"
              autoFocus
              className="w-full pl-9 pr-4 py-3 bg-background text-foreground rounded-2xl border border-border focus:border-accent focus:outline-none text-base"
            />
          </div>
        </div>

        <div className="border-t border-border" />

        <div className="flex-1 overflow-y-auto p-2">
          {loading && (
            <div className="text-center py-8 text-muted text-sm">
              Searching...
            </div>
          )}
          {!loading && displayTracks.length === 0 && query.trim() && (
            <div className="text-center py-8 text-muted text-sm">
              No results found
            </div>
          )}
          {!loading && displayTracks.length === 0 && !query.trim() && (
            <div className="text-center py-8 text-muted text-sm">
              Search for a song to add
            </div>
          )}
          {!loading &&
            displayTracks.map((track) => (
              <button
                key={track.id}
                onClick={() => onSelect(track)}
                className="flex items-center gap-3 w-full px-3 py-2.5 hover:bg-background rounded-xl transition-colors text-left"
              >
                {track.album.images[2]?.url && (
                  <Image
                    src={track.album.images[2].url}
                    alt={track.album.name}
                    width={40}
                    height={40}
                    className="rounded-lg shrink-0"
                    unoptimized
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-foreground text-sm font-medium truncate">
                    {track.name}
                  </p>
                  <p className="text-muted text-xs truncate">
                    {track.artists.map((a) => a.name).join(", ")}
                  </p>
                </div>
                <span className="text-muted text-xs shrink-0">
                  {formatDuration(track.duration_ms)}
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}
