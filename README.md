# Vetto — South African Peer-to-Peer Escrow PWA

Vetto is an installable Progressive Web App (PWA) demonstrating South African peer-to-peer escrow with rotating 60-second QR & OTP handovers, simulated PayShap/RTC instant payouts, and real-time Scam & Proof-of-Payment inspection.

## Hosting the Interactive Demo on GitHub Pages

1. Push this repository to GitHub (use the **GitHub** panel in AI Studio or `git push`).
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Push to `main` (or trigger **Deploy Vetto PWA to GitHub Pages** manually from the **Actions** tab). Your installable PWA demo will publish at `https://<your-username>.github.io/<repo-name>/`.

## How Demo Mode Works

- **GitHub Pages & Offline PWA Mode**: Because GitHub Pages serves static files without a Node.js server, Vetto automatically runs in **Interactive Demo Mode** using `localStorage` persistence, client-side rotating 60-second TOTP & QR generation, South African scam pattern detection, and 15-digit IMEI Luhn + Proof-of-Payment forensic inspection. Testers can click **Reset Demo** at any time to restore the initial sample deals.
- **Full-Stack Server Mode**: Running `npm run dev` locally or hosting the Node.js server (`server.ts`) with `GEMINI_API_KEY` automatically connects Vetto to the server-side Gemini AI fraud & multimodal vision endpoints.

## Local Development

```bash
npm install
npm run dev      # Full-stack Express + Vite server on http://localhost:3000
npm run build    # Static PWA production build into dist/
npm run preview  # Preview the static GitHub Pages PWA build locally
```
