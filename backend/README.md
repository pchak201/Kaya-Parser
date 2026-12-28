# Kaya API

Install the backend dependencies:

```powershell
py -m pip install requests beautifulsoup4 python-dotenv fastapi uvicorn
```

Start the API from this directory:

```powershell
uvicorn api:app --reload --host 0.0.0.0 --port 8000
```

For a physical phone, set `EXPO_PUBLIC_API_URL` in `mobile/.env` to the computer's LAN IPv4 address,
for example `http://192.168.1.100:8000`. Do not use `localhost` for a physical phone.

For local development you may also set a shared `KAYA_API_KEY` in `backend/.env` and the matching
`EXPO_PUBLIC_API_KEY` in `mobile/.env`. For public deployment, put the API behind HTTPS and keep
the API key in server/device configuration rather than source code.
