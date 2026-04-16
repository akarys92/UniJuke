import { NextRequest, NextResponse } from "next/server";
import {
  getCurrentPlayback,
  getDevices,
  getQueue as getSpotifyQueue,
  addToSpotifyQueue,
  startPlaylist,
  playTrack,
  refreshAccessToken,
  spotifyFetch,
} from "@/lib/spotify";
import {
  getSession,
  updateSession,
  replenishQueue,
  advanceQueue,
  shuffleArray,
} from "@/lib/queue";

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

interface SpotifyTrack {
  uri: string;
  name: string;
  artists: Array<{ name: string }>;
  album: { images: Array<{ url: string }> };
}

// GET current playback or queue
export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get("sessionId");
  const type = request.nextUrl.searchParams.get("type") || "playback";

  if (!sessionId) {
    return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
  }

  try {
    const token = await getValidToken(sessionId);

    if (type === "devices") {
      const devices = await getDevices(token);
      return NextResponse.json(devices);
    }

    if (type === "queue") {
      const queue = await replenishQueue(sessionId);
      return NextResponse.json({ queue });
    }

    const playback = await getCurrentPlayback(token);
    return NextResponse.json(playback ?? { is_playing: false });
  } catch (error) {
    console.error("Playback error:", error);
    return NextResponse.json({ error: "Playback failed" }, { status: 500 });
  }
}

// POST: playback actions
export async function POST(request: NextRequest) {
  const { sessionId, action, uri } = await request.json();

  if (!sessionId) {
    return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
  }

  try {
    const token = await getValidToken(sessionId);

    if (action === "queue" && uri) {
      await addToSpotifyQueue(uri, token);
      return NextResponse.json({ success: true });
    }

    if (action === "start-playlist" && uri) {
      const devicesRes = await getDevices(token);
      const devices = devicesRes?.devices ?? [];
      const activeDevice = devices.find((d: { is_active: boolean }) => d.is_active);
      const device = activeDevice || devices[0];

      if (!device) {
        return NextResponse.json(
          { error: "No Spotify device found. Open Spotify on a device first." },
          { status: 400 }
        );
      }

      // Start the playlist on the device
      try {
        await startPlaylist(uri, token, device.id);
      } catch (err) {
        console.log("Playlist start failed, trying transfer first:", err);
        // Try transferring playback to the device first
        try {
          await fetch(`https://api.spotify.com/v1/me/player`, {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ device_ids: [device.id], play: false }),
          });
          await new Promise((resolve) => setTimeout(resolve, 1500));
          await startPlaylist(uri, token, device.id);
        } catch {
          // Continue anyway — we'll still populate our queue
          console.log("Could not start playlist, continuing with queue population");
        }
      }

      // Wait for playback to start, then grab tracks from Spotify's queue
      await new Promise((resolve) => setTimeout(resolve, 2000));

      // Use Spotify's own queue to seed our track pool
      let tracks: SpotifyTrack[] = [];
      try {
        const spotifyQueue = await getSpotifyQueue(token);
        const currentTrack = spotifyQueue?.currently_playing as SpotifyTrack | null;
        const queuedTracks = (spotifyQueue?.queue ?? []) as SpotifyTrack[];

        if (currentTrack?.uri) tracks.push(currentTrack);
        tracks.push(...queuedTracks.filter((t: SpotifyTrack) => t?.uri));
      } catch (err) {
        console.log("Could not fetch Spotify queue:", err);
      }

      // If we got tracks from Spotify's queue, use those as our pool
      // Otherwise fall back to searching for popular tracks
      if (tracks.length < 10) {
        try {
          // Search for popular tracks in various genres to fill the pool
          const genres = ["pop hits", "top 40", "dance pop", "indie hits", "rock classics"];
          for (const genre of genres) {
            if (tracks.length >= 50) break;
            const results = await spotifyFetch(
              `/search?q=${encodeURIComponent(genre)}&type=track&limit=20&market=from_token`,
              token
            );
            const searchTracks = (results?.tracks?.items ?? []) as SpotifyTrack[];
            tracks.push(...searchTracks.filter((t: SpotifyTrack) => t?.uri));
          }
        } catch (err) {
          console.log("Search fallback failed:", err);
        }
      }

      // Deduplicate by URI
      const seen = new Set<string>();
      tracks = tracks.filter((t) => {
        if (seen.has(t.uri)) return false;
        seen.add(t.uri);
        return true;
      });

      if (tracks.length === 0) {
        return NextResponse.json(
          { error: "Could not find any tracks to populate the queue." },
          { status: 400 }
        );
      }

      // Build metadata lookup and shuffled pool
      const playlistTracks: Record<string, { name: string; artist: string; albumArt: string }> = {};
      for (const t of tracks) {
        playlistTracks[t.uri] = {
          name: t.name,
          artist: t.artists.map((a: { name: string }) => a.name).join(", "),
          albumArt: t.album.images[0]?.url ?? "",
        };
      }
      const playlistPool = shuffleArray(Object.keys(playlistTracks)) as string[];
      const playlistId = uri.split(":")[2] || "search-seeded";

      await updateSession(sessionId, { playlistId, playlistPool, playlistTracks });

      // Fill our queue to 10 songs
      await replenishQueue(sessionId);

      // Pop the first song and play it — queue now only has upcoming songs
      const { toPlay, queue } = await advanceQueue(sessionId);
      if (toPlay) {
        try {
          await playTrack(toPlay.trackUri, token, device.id);
          console.log(`Playing first track: ${toPlay.trackName}`);
        } catch (err) {
          console.error("Failed to start managed playback:", err);
        }
      }

      return NextResponse.json({
        success: true,
        device: device.name,
        queueSize: queue.length,
        trackPoolSize: tracks.length,
      });
    }

    if (action === "advance") {
      // Pop queue[0] — that's the next song to play.
      const { toPlay, queue } = await advanceQueue(sessionId);

      if (toPlay) {
        // Retry playTrack up to 3 times with verification
        let confirmed = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await playTrack(toPlay.trackUri, token);
            // Wait a moment then verify Spotify obeyed
            await new Promise((r) => setTimeout(r, 500));
            const playback = await getCurrentPlayback(token);
            if (playback?.item?.uri === toPlay.trackUri) {
              confirmed = true;
              console.log(`Now playing: ${toPlay.trackName} (attempt ${attempt + 1})`);
              break;
            }
            console.log(`playTrack attempt ${attempt + 1} didn't take effect, retrying...`);
          } catch (err) {
            console.error(`playTrack attempt ${attempt + 1} failed:`, err);
          }
        }
        if (!confirmed) {
          console.warn(`Could not confirm playback of ${toPlay.trackName} after 3 attempts`);
        }
      }

      return NextResponse.json({
        success: true,
        nowPlaying: toPlay?.trackName,
        queueSize: queue.length,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Playback action error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
