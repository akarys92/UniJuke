import { NextRequest, NextResponse } from "next/server";
import { v4 as uuid } from "uuid";
import { createSongRequest, getQueue, getSongRequest } from "@/lib/queue";
import { calculatePrice } from "@/lib/pricing";

// POST: create a payment request for a song at a specific position
export async function POST(request: NextRequest) {
  const { sessionId, itemId, trackUri, trackName, artist, albumArt, position } =
    await request.json();

  if (!sessionId || !trackUri || !trackName) {
    return NextResponse.json(
      { error: "Missing required fields" },
      { status: 400 }
    );
  }

  const queue = await getQueue(sessionId);
  // Position is where the user wants the song. Songs skipped = items between
  // current position (end of queue) and desired position.
  const currentIndex = queue.findIndex((q) => q.id === itemId);
  const currentPos = currentIndex >= 0 ? currentIndex : queue.length;
  const skipped = Math.max(0, currentPos - position);
  const pricing = calculatePrice(queue.length, position);

  const requestId = uuid();
  await createSongRequest({
    id: requestId,
    sessionId,
    itemId: itemId ?? "",
    trackUri,
    trackName,
    artist: artist ?? "Unknown",
    albumArt: albumArt ?? "",
    position,
    priceUni: pricing.total,
    paid: false,
    createdAt: Date.now(),
  });

  return NextResponse.json({
    requestId,
    itemId,
    price: pricing,
  });
}

// GET: check request status
export async function GET(request: NextRequest) {
  const requestId = request.nextUrl.searchParams.get("id");
  if (!requestId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const songRequest = await getSongRequest(requestId);
  if (!songRequest) {
    return NextResponse.json({ error: "Request not found" }, { status: 404 });
  }

  return NextResponse.json(songRequest);
}
