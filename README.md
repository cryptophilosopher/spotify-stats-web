# Spotify Stats Web

A standalone React + TypeScript web app that shows your Spotify profile, top artists, and top tracks using Spotify OAuth (Authorization Code + PKCE).

## 1. Create a Spotify app

1. Go to https://developer.spotify.com/dashboard
2. Create an app
3. In app settings, add this Redirect URI:
   - `http://127.0.0.1:5173`

## 2. Configure environment

1. Copy `.env.example` to `.env`
2. Fill in your client ID:

```env
VITE_SPOTIFY_CLIENT_ID=your_real_client_id
VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173
```

## 3. Run locally

```bash
npm install
npm run dev
```

Then open `http://127.0.0.1:5173` and sign in with Spotify.

## Notes

- This app intentionally uses PKCE, so no client secret is required.
- Tokens are stored in browser local storage for local development convenience.
- If you change the dev port, update both `.env` and Spotify Redirect URI settings.
