/**
 * Integration test for queue → Spotify playback flow.
 * Usage: npx tsx scripts/test-queue-flow.ts
 */

import { kv } from "../lib/kv";
import { getQueue, replenishQueue, advanceQueue, getSession, addPendingSong, confirmSongPosition, getNowPlaying } from "../lib/queue";
import { getCurrentPlayback, playTrack, refreshAccessToken, setShuffle, spotifyFetch } from "../lib/spotify";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function getValidToken(sessionId: string): Promise<string> {
  const session = await getSession(sessionId);
  if (!session) throw new Error("Session not found");
  if (Date.now() > session.tokenExpiresAt - 60000) {
    const refreshed = await refreshAccessToken(session.spotifyRefreshToken);
    await kv.set(`session:${sessionId}`, {
      ...session,
      spotifyAccessToken: refreshed.access_token,
      tokenExpiresAt: Date.now() + refreshed.expires_in * 1000,
    });
    return refreshed.access_token;
  }
  return session.spotifyAccessToken;
}

async function getSpotifyState(token: string): Promise<{ uri: string; name: string; shuffle: boolean; progress: number } | null> {
  const playback = await getCurrentPlayback(token);
  if (!playback?.item) return null;
  return {
    uri: playback.item.uri,
    name: playback.item.name,
    shuffle: playback.shuffle_state ?? false,
    progress: playback.progress_ms ?? 0,
  };
}

async function findSessionId(): Promise<string> {
  const fs = await import("fs");
  const path = await import("path");
  const storePath = path.join(process.cwd(), ".kv-store.json");
  const data = JSON.parse(fs.readFileSync(storePath, "utf-8"));
  let latestSession: string | null = null;
  let latestTime = 0;
  for (const key of Object.keys(data)) {
    if (key.startsWith("session:")) {
      const session = JSON.parse(data[key].value);
      if (session.createdAt > latestTime && session.playlistId) {
        latestTime = session.createdAt;
        latestSession = session.id;
      }
    }
  }
  if (!latestSession) throw new Error("No active session found");
  return latestSession;
}

/**
 * Play a track and wait for Spotify to confirm it's actually playing.
 * Returns the confirmed state or null if timed out.
 */
async function playAndConfirm(
  trackUri: string,
  token: string,
  maxAttempts = 3
): Promise<{ uri: string; name: string } | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await playTrack(trackUri, token);
    // Wait then check
    for (let i = 0; i < 6; i++) {
      await sleep(500);
      const state = await getSpotifyState(token);
      if (state?.uri === trackUri) return state;
    }
    if (attempt < maxAttempts - 1) {
      console.log(`    retry ${attempt + 2}/${maxAttempts}...`);
    }
  }
  const state = await getSpotifyState(token);
  return state?.uri === trackUri ? state : null;
}

let passed = 0;
let failed = 0;

function pass(msg: string) { console.log(`  ✓ ${msg}`); passed++; }
function fail(msg: string) { console.log(`  ✗ ${msg}`); failed++; }

async function main() {
  console.log("=== Queue → Spotify Playback Test ===\n");

  const sessionId = await findSessionId();
  const token = await getValidToken(sessionId);
  console.log(`Session: ${sessionId}\n`);

  // Check & fix shuffle
  const state = await getSpotifyState(token);
  console.log(`Spotify: ${state?.name ?? "nothing"} | shuffle: ${state?.shuffle} | progress: ${state?.progress}ms`);
  if (state?.shuffle) {
    console.log("Turning off shuffle...");
    await setShuffle(false, token);
    await sleep(500);
  }

  // Show queue
  const queue = await getQueue(sessionId);
  console.log(`\nQueue (${queue.length} upcoming):`);
  queue.slice(0, 5).forEach((q, i) => {
    console.log(`  [${i}] ${q.trackName} — ${q.artist} (${q.source})`);
  });
  console.log();

  // ──── TEST 1: Direct playTrack reliability ────
  console.log("TEST 1: Direct playTrack — does Spotify obey?");
  const testTrack = queue[0];
  if (!testTrack) { fail("Queue empty"); return; }

  console.log(`  Playing: ${testTrack.trackName} (${testTrack.trackUri})`);
  const confirmed = await playAndConfirm(testTrack.trackUri, token);
  if (confirmed) {
    pass(`Spotify confirmed: ${confirmed.name}`);
  } else {
    const actual = await getSpotifyState(token);
    fail(`Spotify playing ${actual?.name} (${actual?.uri}), expected ${testTrack.trackName}`);
  }
  console.log();

  // ──── TEST 2: Play a different track ────
  console.log("TEST 2: Play a different track");
  const testTrack2 = queue.length > 2 ? queue[2] : queue[0];
  console.log(`  Playing: ${testTrack2.trackName}`);
  const confirmed2 = await playAndConfirm(testTrack2.trackUri, token);
  if (confirmed2) {
    pass(`Spotify confirmed: ${confirmed2.name}`);
  } else {
    const actual = await getSpotifyState(token);
    fail(`Spotify playing ${actual?.name}, expected ${testTrack2.trackName}`);
  }
  console.log();

  // ──── TEST 3: advanceQueue + play ────
  console.log("TEST 3: advanceQueue + play");
  const qBefore = await getQueue(sessionId);
  const expected = qBefore[0];
  console.log(`  queue[0] = ${expected?.trackName}`);

  const result = await advanceQueue(sessionId);
  console.log(`  toPlay = ${result.toPlay?.trackName}`);

  if (result.toPlay?.trackUri === expected?.trackUri) {
    pass("advanceQueue returned correct song");
  } else {
    fail(`Expected ${expected?.trackName}, got ${result.toPlay?.trackName}`);
  }

  if (result.toPlay) {
    const c = await playAndConfirm(result.toPlay.trackUri, token);
    if (c) {
      pass(`Spotify confirmed: ${c.name}`);
    } else {
      const actual = await getSpotifyState(token);
      fail(`Spotify playing ${actual?.name}, expected ${result.toPlay.trackName}`);
    }
  }
  console.log();

  // ──── TEST 4: Insert paid song at position 0, advance, play ────
  console.log("TEST 4: Paid song at position 0");
  const qNow = await getQueue(sessionId);
  const paidSource = qNow.length > 3 ? qNow[3] : qNow[0];
  const pendingId = `test-paid-${Date.now()}`;

  await addPendingSong(sessionId, {
    id: pendingId,
    trackUri: paidSource.trackUri,
    trackName: `PAID: ${paidSource.trackName}`,
    artist: paidSource.artist,
    albumArt: paidSource.albumArt,
    addedAt: Date.now(),
  });
  await confirmSongPosition(sessionId, pendingId, 0);

  const qAfter = await getQueue(sessionId);
  console.log(`  queue[0] = ${qAfter[0]?.trackName} (${qAfter[0]?.source})`);

  if (qAfter[0]?.id === pendingId) {
    pass("Paid song at position 0");
  } else {
    fail(`Position 0 is ${qAfter[0]?.trackName}`);
  }

  const result4 = await advanceQueue(sessionId);
  console.log(`  toPlay = ${result4.toPlay?.trackName}`);

  if (result4.toPlay?.id === pendingId) {
    pass("advanceQueue returned paid song");
  } else {
    fail(`Expected paid song, got ${result4.toPlay?.trackName}`);
  }

  if (result4.toPlay) {
    const c = await playAndConfirm(result4.toPlay.trackUri, token);
    if (c) {
      pass(`Spotify confirmed: ${c.name}`);
    } else {
      const actual = await getSpotifyState(token);
      fail(`Spotify playing ${actual?.name}, expected ${result4.toPlay.trackName}`);
    }
  }
  console.log();

  // ──── TEST 5: 5 consecutive advances ────
  console.log("TEST 5: Five consecutive advances");
  for (let i = 0; i < 5; i++) {
    const q = await getQueue(sessionId);
    const r = await advanceQueue(sessionId);
    if (!r.toPlay) { fail(`Advance ${i + 1}: nothing to play`); continue; }

    if (r.toPlay.trackUri === q[0]?.trackUri) {
      pass(`Advance ${i + 1}: ${r.toPlay.trackName}`);
    } else {
      fail(`Advance ${i + 1}: expected ${q[0]?.trackName}, got ${r.toPlay.trackName}`);
    }

    const c = await playAndConfirm(r.toPlay.trackUri, token);
    if (c) {
      pass(`  Spotify: ${c.name}`);
    } else {
      const actual = await getSpotifyState(token);
      fail(`  Spotify: ${actual?.name}, expected ${r.toPlay.trackName}`);
    }
  }
  console.log();

  console.log(`=== Results: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(console.error);
