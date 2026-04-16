"use client";

import { useState, useEffect } from "react";
import { calculatePrice } from "@/lib/pricing";

interface PositionPickerProps {
  queueLength: number;
  onConfirm: (position: number, price: number) => void;
  onCancel: () => void;
  trackName: string;
}

export default function PositionPicker({
  queueLength,
  onConfirm,
  onCancel,
  trackName,
}: PositionPickerProps) {
  const [position, setPosition] = useState(queueLength);
  const [pricing, setPricing] = useState(
    calculatePrice(queueLength, queueLength)
  );

  useEffect(() => {
    setPricing(calculatePrice(queueLength, position));
  }, [position, queueLength]);

  return (
    <div className="bg-zinc-800 rounded-2xl p-6 border border-zinc-700">
      <h3 className="text-xl font-bold text-white mb-1">
        Add to Queue
      </h3>
      <p className="text-zinc-400 mb-6 truncate">{trackName}</p>

      <div className="mb-6">
        <label className="text-sm text-zinc-400 mb-2 block">
          Queue Position
        </label>
        <input
          type="range"
          min={0}
          max={queueLength}
          value={position}
          onChange={(e) => setPosition(Number(e.target.value))}
          className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-pink-500"
        />
        <div className="flex justify-between text-sm text-zinc-500 mt-1">
          <span>Next up</span>
          <span>End of queue</span>
        </div>
      </div>

      <div className="bg-zinc-900 rounded-xl p-4 mb-6">
        <div className="flex justify-between text-sm text-zinc-400">
          <span>Base price</span>
          <span>{pricing.base.toFixed(4)} UNI</span>
        </div>
        {pricing.skipped > 0 && (
          <div className="flex justify-between text-sm text-zinc-400 mt-1">
            <span>Skip fee ({pricing.skipped} songs)</span>
            <span>{pricing.skipFee.toFixed(4)} UNI</span>
          </div>
        )}
        <div className="border-t border-zinc-700 mt-2 pt-2 flex justify-between text-white font-bold">
          <span>Total</span>
          <span>{pricing.total.toFixed(4)} UNI</span>
        </div>
        <p className="text-xs text-zinc-500 mt-2">
          50% to venue / 50% burned in TokenJar
        </p>
      </div>

      <div className="flex gap-3">
        <button
          onClick={onCancel}
          className="flex-1 py-3 bg-zinc-700 hover:bg-zinc-600 text-white rounded-xl font-semibold transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={() => onConfirm(position, pricing.total)}
          className="flex-1 py-3 bg-pink-600 hover:bg-pink-500 text-white rounded-xl font-semibold transition-colors"
        >
          Get QR Code
        </button>
      </div>
    </div>
  );
}
