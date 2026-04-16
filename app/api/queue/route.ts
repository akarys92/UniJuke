import { NextRequest, NextResponse } from "next/server";
import {
  getQueue,
  replenishQueue,
  addPendingSong,
  confirmSongPosition,
  removePendingSong,
} from "@/lib/queue";
import { v4 as uuid } from "uuid";

// GET: return the managed queue (replenished)
export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
  }

  const queue = await replenishQueue(sessionId);
  return NextResponse.json({ queue });
}

// POST: add a pending song or confirm a position
export async function POST(request: NextRequest) {
  const body = await request.json();
  const { sessionId, action } = body;

  if (!sessionId) {
    return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
  }

  // Add a song to the end of the queue in pending state
  if (action === "add-pending") {
    const { trackUri, trackName, artist, albumArt } = body;
    if (!trackUri || !trackName) {
      return NextResponse.json({ error: "Missing track info" }, { status: 400 });
    }

    const item = {
      id: `user-${uuid()}`,
      trackUri,
      trackName,
      artist: artist ?? "Unknown",
      albumArt: albumArt ?? "",
      addedAt: Date.now(),
    };

    const queue = await addPendingSong(sessionId, item);
    return NextResponse.json({ queue, itemId: item.id });
  }

  // Confirm a pending song at a specific position (after payment)
  if (action === "confirm-position") {
    const { itemId, position } = body;
    if (!itemId || position === undefined) {
      return NextResponse.json({ error: "Missing itemId or position" }, { status: 400 });
    }

    const queue = await confirmSongPosition(sessionId, itemId, position);
    return NextResponse.json({ queue });
  }

  // Remove a pending song (user cancelled)
  if (action === "remove-pending") {
    const { itemId } = body;
    if (!itemId) {
      return NextResponse.json({ error: "Missing itemId" }, { status: 400 });
    }

    const queue = await removePendingSong(sessionId, itemId);
    return NextResponse.json({ queue });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
