type SpotifyImage = {
  url: string;
  width: number;
  height: number;
};

type SpotifyArtist = {
  id: string;
  name: string;
  genres: string[];
  popularity: number;
  external_urls: { spotify: string };
  images: SpotifyImage[];
};

type SpotifyTrack = {
  id: string;
  name: string;
  popularity: number;
  external_urls: { spotify: string };
  album: {
    name: string;
    images: SpotifyImage[];
  };
  artists: Array<{ id: string; name: string }>;
};

type TopResponse<T> = {
  items: T[];
};

type SpotifyProfile = {
  display_name: string;
  email?: string;
  product?: string;
  images?: SpotifyImage[];
  external_urls?: { spotify: string };
};

type TimeRange = "short_term" | "medium_term" | "long_term";

type TokenState = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

const SPOTIFY_ACCOUNTS = "https://accounts.spotify.com";
const SPOTIFY_API = "https://api.spotify.com/v1";
const SCOPES = ["user-read-email", "user-top-read"].join(" ");
const TOKEN_STORAGE_KEY = "spotify_stats_token_v1";
const PKCE_VERIFIER_KEY = "spotify_pkce_verifier_v1";
const CLIENT_ID = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim();
const REDIRECT_URI = ((import.meta.env.VITE_SPOTIFY_REDIRECT_URI as string | undefined)?.trim() || window.location.origin).replace(/\/$/, "");

function randomString(length: number): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => chars[byte % chars.length]).join("");
}

async function sha256(plain: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(plain));
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let str = "";
  for (const byte of bytes) {
    str += String.fromCharCode(byte);
  }
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const digest = await sha256(verifier);
  return base64UrlEncode(digest);
}

function readStoredToken(): TokenState | null {
  const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TokenState;
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.expiresAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

function storeToken(token: TokenState): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(token));
}

function clearToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
}

async function exchangeCodeForToken(code: string): Promise<TokenState> {
  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  if (!verifier) {
    throw new Error("Missing PKCE verifier. Please sign in again.");
  }

  const body = new URLSearchParams({
    client_id: CLIENT_ID ?? "",
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });

  const res = await fetch(`${SPOTIFY_ACCOUNTS}/api/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    throw new Error("Spotify token exchange failed.");
  }

  const json = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const token: TokenState = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };

  storeToken(token);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  return token;
}

async function refreshAccessToken(refreshToken: string): Promise<TokenState> {
  const body = new URLSearchParams({
    client_id: CLIENT_ID ?? "",
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });

  const res = await fetch(`${SPOTIFY_ACCOUNTS}/api/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    throw new Error("Spotify token refresh failed. Please sign in again.");
  }

  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const token: TokenState = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? refreshToken,
    expiresAt: Date.now() + json.expires_in * 1000,
  };

  storeToken(token);
  return token;
}

async function getValidAccessToken(): Promise<string> {
  const token = readStoredToken();
  if (!token) {
    throw new Error("Not signed in.");
  }

  const oneMinute = 60_000;
  if (Date.now() < token.expiresAt - oneMinute) {
    return token.accessToken;
  }

  const refreshed = await refreshAccessToken(token.refreshToken);
  return refreshed.accessToken;
}

async function spotifyGet<T>(path: string): Promise<T> {
  const accessToken = await getValidAccessToken();
  const res = await fetch(`${SPOTIFY_API}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      clearToken();
    }
    throw new Error(`Spotify request failed (${res.status}).`);
  }

  return (await res.json()) as T;
}

async function startSpotifyLogin(): Promise<void> {
  if (!CLIENT_ID) {
    throw new Error("Missing VITE_SPOTIFY_CLIENT_ID in your .env file.");
  }

  const verifier = randomString(64);
  const challenge = await generateCodeChallenge(verifier);
  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    scope: SCOPES,
    code_challenge_method: "S256",
    code_challenge: challenge,
    redirect_uri: REDIRECT_URI,
  });

  window.location.assign(`${SPOTIFY_ACCOUNTS}/authorize?${params.toString()}`);
}

function topImage(images: SpotifyImage[] | undefined): string | null {
  return images?.[0]?.url ?? null;
}

function timeRangeLabel(value: TimeRange): string {
  switch (value) {
    case "short_term":
      return "Last 4 weeks";
    case "medium_term":
      return "Last 6 months";
    case "long_term":
      return "All time";
  }
}

import { useEffect, useState } from "react";

export default function App() {
  const [booting, setBooting] = useState(true);
  const [isAuthed, setIsAuthed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<SpotifyProfile | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>("medium_term");
  const [artists, setArtists] = useState<SpotifyArtist[]>([]);
  const [tracks, setTracks] = useState<SpotifyTrack[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const url = new URL(window.location.href);
        const code = url.searchParams.get("code");
        const authError = url.searchParams.get("error");

        if (authError) {
          throw new Error(`Spotify login failed: ${authError}`);
        }

        if (code) {
          await exchangeCodeForToken(code);
          url.searchParams.delete("code");
          url.searchParams.delete("state");
          window.history.replaceState({}, document.title, url.pathname);
        }

        const token = readStoredToken();
        setIsAuthed(Boolean(token));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Startup failed.");
        clearToken();
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!isAuthed) {
      setProfile(null);
      setArtists([]);
      setTracks([]);
      return;
    }

    void (async () => {
      try {
        setBusy(true);
        setError(null);

        const [me, topArtists, topTracks] = await Promise.all([
          spotifyGet<SpotifyProfile>("/me"),
          spotifyGet<TopResponse<SpotifyArtist>>(`/me/top/artists?limit=10&time_range=${timeRange}`),
          spotifyGet<TopResponse<SpotifyTrack>>(`/me/top/tracks?limit=10&time_range=${timeRange}`),
        ]);

        setProfile(me);
        setArtists(topArtists.items);
        setTracks(topTracks.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load Spotify stats.");
      } finally {
        setBusy(false);
      }
    })();
  }, [isAuthed, timeRange]);

  function signOut() {
    clearToken();
    setIsAuthed(false);
    setProfile(null);
    setArtists([]);
    setTracks([]);
    setError(null);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>Spotify Stats Dashboard</h1>
          <p>Top artists and tracks from your Spotify account.</p>
        </div>
        <div className="actions">
          {isAuthed ? (
            <button className="secondary" onClick={signOut}>Sign out</button>
          ) : (
            <button onClick={() => void startSpotifyLogin()}>Sign in with Spotify</button>
          )}
        </div>
      </header>

      {!CLIENT_ID ? (
        <section className="card">
          <h2>Setup required</h2>
          <p>Add your Spotify client ID to `.env` before signing in.</p>
          <pre>VITE_SPOTIFY_CLIENT_ID=your_client_id</pre>
        </section>
      ) : null}

      {error ? <p className="error">{error}</p> : null}

      {booting ? <p className="muted">Loading app...</p> : null}

      {isAuthed && !booting ? (
        <>
          <section className="card controls-row">
            <div className="profile-row">
              {topImage(profile?.images) ? <img src={topImage(profile?.images) ?? ""} alt="Profile" className="avatar" /> : null}
              <div>
                <h2>{profile?.display_name ?? "Spotify User"}</h2>
                <p className="muted">
                  {profile?.email ?? "Email hidden"}
                  {profile?.product ? ` | Plan: ${profile.product}` : ""}
                </p>
              </div>
            </div>

            <label className="range-picker">
              Time range
              <select value={timeRange} onChange={(e) => setTimeRange(e.target.value as TimeRange)}>
                <option value="short_term">Last 4 weeks</option>
                <option value="medium_term">Last 6 months</option>
                <option value="long_term">All time</option>
              </select>
            </label>
          </section>

          {busy ? <p className="muted">Loading stats...</p> : null}

          <section className="stats-grid">
            <article className="card">
              <h2>Top Artists</h2>
              <p className="muted">{timeRangeLabel(timeRange)}</p>
              <ol className="rank-list">
                {artists.map((artist) => (
                  <li key={artist.id} className="rank-item">
                    {topImage(artist.images) ? <img className="cover" src={topImage(artist.images) ?? ""} alt={artist.name} /> : <div className="cover empty" />}
                    <div>
                      <a href={artist.external_urls.spotify} target="_blank" rel="noreferrer">{artist.name}</a>
                      <p className="muted small">{artist.genres.slice(0, 3).join(", ") || "No genres listed"}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </article>

            <article className="card">
              <h2>Top Tracks</h2>
              <p className="muted">{timeRangeLabel(timeRange)}</p>
              <ol className="rank-list">
                {tracks.map((track) => (
                  <li key={track.id} className="rank-item">
                    {topImage(track.album.images) ? <img className="cover" src={topImage(track.album.images) ?? ""} alt={track.name} /> : <div className="cover empty" />}
                    <div>
                      <a href={track.external_urls.spotify} target="_blank" rel="noreferrer">{track.name}</a>
                      <p className="muted small">{track.artists.map((a) => a.name).join(", ")} | {track.album.name}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </article>
          </section>
        </>
      ) : null}
    </div>
  );
}
