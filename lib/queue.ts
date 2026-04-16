import { kv } from "./kv";

export interface QueueItem {
  id: string;
  trackUri: string;
  trackName: string;
  artist: string;
  albumArt: string;
  addedAt: number;
  /** "auto" = filled from playlist, "user" = paid request, "pending" = user added but not paid */
  source: "auto" | "user" | "pending";
  requestId?: string;
}

export interface Session {
  id: string;
  spotifyAccessToken: string;
  spotifyRefreshToken: string;
  tokenExpiresAt: number;
  houseWallet: string;
  playlistId: string;
  playlistPool: string[];
  playlistTracks: Record<string, { name: string; artist: string; albumArt: string }>;
  createdAt: number;
}

export interface SongRequest {
  id: string;
  sessionId: string;
  itemId: string;
  trackUri: string;
  trackName: string;
  artist: string;
  albumArt: string;
  position: number;
  priceUni: number;
  paid: boolean;
  txHash?: string;
  createdAt: number;
}

const MIN_QUEUE_SIZE = 10;

function sessionKey(id: string) {
  return `session:${id}`;
}
function queueKey(sessionId: string) {
  return `queue:${sessionId}`;
}
function nowPlayingKey(sessionId: string) {
  return `now-playing:${sessionId}`;
}
function requestKey(id: string) {
  return `request:${id}`;
}

// --- Session ---

export async function createSession(session: Session): Promise<void> {
  await kv.set(sessionKey(session.id), session);
}

export async function getSession(id: string): Promise<Session | null> {
  return kv.get<Session>(sessionKey(id));
}

export async function updateSession(
  id: string,
  updates: Partial<Session>
): Promise<void> {
  kv.update<Session>(sessionKey(id), (session) => {
    if (!session) throw new Error("Session not found");
    return { ...session, ...updates };
  });
}

// --- Queue ---

export async function getQueue(sessionId: string): Promise<QueueItem[]> {
  return (await kv.get<QueueItem[]>(queueKey(sessionId))) ?? [];
}

export async function setQueue(sessionId: string, queue: QueueItem[]): Promise<void> {
  await kv.set(queueKey(sessionId), queue);
}

/**
 * Ensure the queue always has at least MIN_QUEUE_SIZE songs.
 * Uses kv.update for atomic read-modify-write.
 */
export async function replenishQueue(sessionId: string): Promise<QueueItem[]> {
  const session = await getSession(sessionId);
  if (!session) return await getQueue(sessionId);

  const result = kv.update<QueueItem[]>(queueKey(sessionId), (queue) => {
    const current = queue ?? [];
    const needed = MIN_QUEUE_SIZE - current.length;
    if (needed <= 0) return current;

    const pool = [...session.playlistPool];
    const added: QueueItem[] = [];

    for (let i = 0; i < needed && pool.length > 0; i++) {
      const uri = pool.shift()!;
      const meta = session.playlistTracks[uri];
      if (!meta) continue;

      added.push({
        id: `auto-${Date.now()}-${i}`,
        trackUri: uri,
        trackName: meta.name,
        artist: meta.artist,
        albumArt: meta.albumArt,
        addedAt: Date.now(),
        source: "auto",
      });
    }

    // Update pool (fire-and-forget since we're inside the sync update)
    if (pool.length < MIN_QUEUE_SIZE) {
      const allUris = Object.keys(session.playlistTracks);
      const shuffled = shuffleArray(allUris);
      // We need to update session pool outside this sync block
      setTimeout(() => updateSession(sessionId, { playlistPool: shuffled }), 0);
    } else {
      setTimeout(() => updateSession(sessionId, { playlistPool: pool }), 0);
    }

    return [...current, ...added];
  });

  return result;
}

/**
 * Add a user's song to the end of the queue in "pending" state.
 */
export async function addPendingSong(
  sessionId: string,
  item: Omit<QueueItem, "source">
): Promise<QueueItem[]> {
  return kv.update<QueueItem[]>(queueKey(sessionId), (queue) => {
    const current = queue ?? [];
    return [...current, { ...item, source: "pending" as const }];
  });
}

/**
 * Move a pending song to a new position and mark it as "user" (paid).
 * Atomic to prevent race with replenishQueue.
 */
export async function confirmSongPosition(
  sessionId: string,
  itemId: string,
  newPosition: number
): Promise<QueueItem[]> {
  return kv.update<QueueItem[]>(queueKey(sessionId), (queue) => {
    const current = queue ?? [];
    const idx = current.findIndex((q) => q.id === itemId);
    if (idx === -1) throw new Error(`Item ${itemId} not found in queue`);

    const result = [...current];
    const [item] = result.splice(idx, 1);
    item.source = "user";
    const insertAt = Math.min(newPosition, result.length);
    result.splice(insertAt, 0, item);
    return result;
  });
}

/**
 * Remove a pending (unpaid) song from the queue.
 */
export async function removePendingSong(
  sessionId: string,
  itemId: string
): Promise<QueueItem[]> {
  return kv.update<QueueItem[]>(queueKey(sessionId), (queue) => {
    const current = queue ?? [];
    return current.filter((q) => q.id !== itemId || q.source !== "pending");
  });
}

/**
 * Get the currently playing item (tracked separately from the queue).
 */
export async function getNowPlaying(sessionId: string): Promise<QueueItem | null> {
  return kv.get<QueueItem>(nowPlayingKey(sessionId));
}

/**
 * Pop queue[0] — the next song to play. Sets it as "now playing".
 * The queue only contains UPCOMING songs, never the currently playing one.
 * Then replenish to maintain minimum size.
 */
export async function advanceQueue(sessionId: string): Promise<{
  toPlay: QueueItem | null;
  queue: QueueItem[];
}> {
  let toPlay: QueueItem | null = null;

  kv.update<QueueItem[]>(queueKey(sessionId), (queue) => {
    const current = queue ?? [];
    toPlay = current.length > 0 ? current[0] : null;
    return current.slice(1);
  });

  // Store the song we're about to play as "now playing"
  if (toPlay) {
    await kv.set(nowPlayingKey(sessionId), toPlay);
  }

  const updatedQueue = await replenishQueue(sessionId);
  return { toPlay, queue: updatedQueue };
}

// --- Song Requests ---

export async function createSongRequest(request: SongRequest): Promise<void> {
  await kv.set(requestKey(request.id), request, { ex: 600 });
}

export async function getSongRequest(id: string): Promise<SongRequest | null> {
  return kv.get<SongRequest>(requestKey(id));
}

export async function markRequestPaid(id: string, txHash: string): Promise<void> {
  kv.update<SongRequest>(requestKey(id), (req) => {
    if (!req) throw new Error("Request not found");
    return { ...req, paid: true, txHash };
  });
}

// --- Helpers ---

function shuffleArray<T>(arr: T[]): T[] {
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export { shuffleArray };
