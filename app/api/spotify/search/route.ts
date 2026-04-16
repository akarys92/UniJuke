import { NextRequest, NextResponse } from "next/server";
import { searchTracks } from "@/lib/spotify";
import { getSession, updateSession } from "@/lib/queue";
import { refreshAccessToken } from "@/lib/spotify";

async function getValidToken(sessionId: string): Promise<string> {
  const session = await getSession(sessionId);
  if (!session) throw new Error("Session not found");

  if (Date.now() > session.tokenExpiresAt - 60000) {
    const refreshed = await refreshAccessToken(session.spotifyRefreshToken);
    await updateSession(sessionId, {
      spotifyAccessToken: refreshed.access_token,
      tokenExpiresAt: Date.now() + refreshed.expires_in * 1000,
    });
    return refreshed.access_token;
  }

  return session.spotifyAccessToken;
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q");
  const sessionId = request.nextUrl.searchParams.get("sessionId");

  if (!query || !sessionId) {
    return NextResponse.json(
      { error: "Missing q or sessionId" },
      { status: 400 }
    );
  }

  try {
    const token = await getValidToken(sessionId);
    const results = await searchTracks(query, token);
    return NextResponse.json(results);
  } catch (error) {
    console.error("Search error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
