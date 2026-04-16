"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Image from "next/image";
import { calculatePrice } from "@/lib/pricing";

interface QueueItem {
  id: string;
  trackUri: string;
  trackName: string;
  artist: string;
  albumArt: string;
  source: "auto" | "user" | "pending";
}

interface QueueDisplayProps {
  sessionId: string;
  onCheckout: (item: QueueItem, position: number, price: number) => void;
  onCancelPending: (itemId: string) => void;
}

export default function QueueDisplay({
  sessionId,
  onCheckout,
  onCancelPending,
}: QueueDisplayProps) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [pendingPosition, setPendingPosition] = useState<number | null>(null);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragItemId = useRef<string | null>(null);

  const pendingItem = queue.find((q) => q.source === "pending");

  const fetchQueue = useCallback(async () => {
    try {
      const res = await fetch(`/api/queue?sessionId=${sessionId}`);
      if (res.ok) {
        const data = await res.json();
        setQueue(data.queue);
      }
    } catch (err) {
      console.error("Queue fetch error:", err);
    }
  }, [sessionId]);

  useEffect(() => {
    fetchQueue();
    const interval = setInterval(fetchQueue, 3000);
    return () => clearInterval(interval);
  }, [fetchQueue]);

  useEffect(() => {
    if (!pendingItem || pendingPosition === null) {
      setCurrentPrice(null);
      return;
    }
    const queueWithoutPending = queue.length - 1;
    const pricing = calculatePrice(queueWithoutPending, pendingPosition);
    setCurrentPrice(pricing.total);
  }, [pendingPosition, pendingItem, queue.length]);

  useEffect(() => {
    if (pendingItem && pendingPosition === null) {
      const idx = queue.findIndex((q) => q.id === pendingItem.id);
      setPendingPosition(idx >= 0 ? idx : queue.length - 1);
    }
    if (!pendingItem) {
      setPendingPosition(null);
    }
  }, [pendingItem, queue, pendingPosition]);

  const handleDragStart = (e: React.DragEvent, itemId: string) => {
    if (!pendingItem || itemId !== pendingItem.id) return;
    dragItemId.current = itemId;
    setIsDragging(true);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (!dragItemId.current) return;
    e.dataTransfer.dropEffect = "move";
    setPendingPosition(index);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    dragItemId.current = null;
  };

  const handleDragEnd = () => {
    setIsDragging(false);
    dragItemId.current = null;
  };

  const handleLockIn = () => {
    if (!pendingItem || pendingPosition === null || currentPrice === null) return;
    onCheckout(pendingItem, pendingPosition, currentPrice);
  };

  const displayQueue = (() => {
    if (!pendingItem || pendingPosition === null) return queue;
    const withoutPending = queue.filter((q) => q.id !== pendingItem.id);
    const result = [...withoutPending];
    const insertAt = Math.min(pendingPosition, result.length);
    result.splice(insertAt, 0, pendingItem);
    return result;
  })();

  if (queue.length === 0) {
    return (
      <div className="bg-surface rounded-2xl border border-border p-6 text-center">
        <p className="text-muted text-sm">Queue is empty</p>
        <p className="text-muted text-xs mt-1">Waiting for playback...</p>
      </div>
    );
  }

  return (
    <div className="bg-surface rounded-2xl border border-border p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-base font-semibold text-foreground">Up Next</h3>
        <span className="text-xs text-muted bg-background px-2.5 py-1 rounded-full border border-border">
          {queue.length} songs
        </span>
      </div>

      {/* Lock-in bar */}
      {pendingItem && currentPrice !== null && (
        <div className="bg-accent-light border border-accent/20 rounded-2xl p-3 mb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-foreground text-sm font-medium truncate">
                {pendingItem.trackName}
              </p>
              <p className="text-muted text-xs">
                {isDragging ? "Drop to place" : `Position ${(pendingPosition ?? 0) + 1}`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-accent font-bold">
                {currentPrice.toFixed(4)}
              </span>
              <span className="text-accent text-xs">UNI</span>
              {!isDragging && (
                <button
                  onClick={handleLockIn}
                  className="ml-1 px-4 py-2 bg-accent hover:bg-accent-dark text-white rounded-full font-semibold text-sm transition-colors"
                >
                  Lock In
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1 max-h-[500px] overflow-y-auto">
        {displayQueue.map((item, index) => {
          const isPending = item.source === "pending";
          const isUser = item.source === "user";
          const isAtDragPosition = isPending && isDragging;

          return (
            <div
              key={item.id}
              draggable={isPending}
              onDragStart={(e) => handleDragStart(e, item.id)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
              className={`
                flex items-center gap-2.5 p-2 rounded-xl transition-all
                ${isPending
                  ? `bg-accent-light border border-accent/20 cursor-grab active:cursor-grabbing ${isAtDragPosition ? "opacity-40" : ""}`
                  : isUser
                    ? "bg-[#f0f0ff] border border-[#c8c8ff]/30"
                    : "hover:bg-background border border-transparent"
                }
              `}
            >
              <span className="text-muted font-mono text-xs w-5 text-right shrink-0">
                {index + 1}
              </span>
              {item.albumArt && (
                <Image
                  src={item.albumArt}
                  alt={item.trackName}
                  width={36}
                  height={36}
                  className="rounded-lg shrink-0"
                  unoptimized
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-foreground text-sm font-medium truncate">
                  {item.trackName}
                </p>
                <p className="text-muted text-xs truncate">{item.artist}</p>
              </div>

              {isPending && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] text-accent bg-accent/10 px-2 py-0.5 rounded-full font-medium">
                    DRAG
                  </span>
                  <button
                    onClick={() => onCancelPending(item.id)}
                    className="text-muted hover:text-foreground text-base leading-none px-1 transition-colors"
                    title="Remove"
                  >
                    &times;
                  </button>
                </div>
              )}
              {isUser && (
                <span className="text-[10px] text-[#7b61ff] bg-[#7b61ff]/10 px-2 py-0.5 rounded-full font-medium shrink-0">
                  PAID
                </span>
              )}
            </div>
          );
        })}

        {pendingItem && isDragging && (
          <div
            onDragOver={(e) => handleDragOver(e, displayQueue.length)}
            onDrop={handleDrop}
            className="h-10 border border-dashed border-border rounded-xl flex items-center justify-center text-muted text-xs"
          >
            End of queue
          </div>
        )}
      </div>
    </div>
  );
}
