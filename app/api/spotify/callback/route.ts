import { NextRequest, NextResponse } from "next/server";
import { exchangeCode } from "@/lib/spotify";
import { createSession } from "@/lib/queue";
import { v4 as uuid } from "uuid";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");

  if (!code) {
    return NextResponse.json({ error: "No code provided" }, { status: 400 });
  }

  try {
    const baseUrl = process.env.BASE_URL || "http://127.0.0.1:3000";
    const redirectUri = `${baseUrl}/api/spotify/callback`;
    console.log("DEBUG redirect_uri:", redirectUri);
    console.log("DEBUG BASE_URL env:", process.env.BASE_URL);
    console.log("DEBUG NEXT_PUBLIC_BASE_URL env:", process.env.NEXT_PUBLIC_BASE_URL);
    const tokens = await exchangeCode(code, redirectUri);
    const sessionId = uuid();

    // state contains the house wallet address
    const houseWallet = state || "";

    await createSession({
      id: sessionId,
      spotifyAccessToken: tokens.access_token,
      spotifyRefreshToken: tokens.refresh_token,
      tokenExpiresAt: Date.now() + tokens.expires_in * 1000,
      houseWallet,
      playlistId: "",
      playlistPool: [],
      playlistTracks: {},
      createdAt: Date.now(),
    });

    return NextResponse.redirect(
      new URL(`/dashboard/${sessionId}`, request.url)
    );
  } catch (error) {
    console.error("Spotify callback error:", error);
    return NextResponse.json(
      { error: "Authentication failed" },
      { status: 500 }
    );
  }
}
