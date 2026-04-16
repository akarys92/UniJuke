const SPOTIFY_API = "https://api.spotify.com/v1";
const SPOTIFY_AUTH = "https://accounts.spotify.com";

export const SPOTIFY_SCOPES = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "streaming",
  "playlist-read-private",
  "playlist-read-collaborative",
].join(" ");

export function getSpotifyAuthUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.SPOTIFY_CLIENT_ID!,
    scope: SPOTIFY_SCOPES,
    redirect_uri: `${process.env.NEXT_PUBLIC_BASE_URL}/api/spotify/callback`,
    state,
  });
  return `${SPOTIFY_AUTH}/authorize?${params}`;
}

export async function exchangeCode(code: string, redirectUri: string): Promise<{
  access_token: string;
  refresh_token: string;
  expires_in: number;
}> {
  const res = await fetch(`${SPOTIFY_AUTH}/api/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(
        `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
      ).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error("Spotify token exchange error:", res.status, body, "redirect_uri:", redirectUri);
    throw new Error(`Spotify token exchange failed: ${res.status} - ${body}`);
  }
  return res.json();
}

export async function refreshAccessToken(refreshToken: string): Promise<{
  access_token: string;
  expires_in: number;
}> {
  const res = await fetch(`${SPOTIFY_AUTH}/api/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(
        `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
      ).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) throw new Error(`Spotify token refresh failed: ${res.status}`);
  return res.json();
}

export async function spotifyFetch(
  endpoint: string,
  accessToken: string,
  options?: RequestInit
) {
  const res = await fetch(`${SPOTIFY_API}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (res.status === 204) return null;
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Spotify API error ${res.status}: ${body}`);
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Some Spotify endpoints return non-JSON on success (e.g. queue)
    return null;
  }
}

export async function searchTracks(
  query: string,
  accessToken: string,
  limit = 10
) {
  const params = new URLSearchParams({
    q: query,
    type: "track",
    limit: String(limit),
  });
  return spotifyFetch(`/search?${params}`, accessToken);
}

export async function getDevices(accessToken: string) {
  return spotifyFetch("/me/player/devices", accessToken);
}

export async function getCurrentPlayback(accessToken: string) {
  return spotifyFetch("/me/player", accessToken);
}

export async function getQueue(accessToken: string) {
  return spotifyFetch("/me/player/queue", accessToken);
}

export async function addToSpotifyQueue(uri: string, accessToken: string) {
  return spotifyFetch(
    `/me/player/queue?uri=${encodeURIComponent(uri)}`,
    accessToken,
    { method: "POST" }
  );
}

export async function setShuffle(state: boolean, accessToken: string) {
  return spotifyFetch(
    `/me/player/shuffle?state=${state}`,
    accessToken,
    { method: "PUT" }
  );
}

export async function startPlaylist(
  playlistUri: string,
  accessToken: string,
  deviceId?: string
) {
  const params = deviceId ? `?device_id=${deviceId}` : "";
  return spotifyFetch(`/me/player/play${params}`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ context_uri: playlistUri }),
  });
}

export async function playTrack(
  trackUri: string,
  accessToken: string,
  deviceId?: string
) {
  const params = deviceId ? `?device_id=${deviceId}` : "";
  return spotifyFetch(`/me/player/play${params}`, accessToken, {
    method: "PUT",
    body: JSON.stringify({ uris: [trackUri] }),
  });
}

export async function skipToNext(accessToken: string) {
  return spotifyFetch("/me/player/next", accessToken, { method: "POST" });
}

export async function getPlaylistTracks(
  playlistId: string,
  accessToken: string,
  limit = 50
) {
  const params = new URLSearchParams({
    limit: String(limit),
    market: "from_token",
  });
  return spotifyFetch(`/playlists/${playlistId}/tracks?${params}`, accessToken);
}
