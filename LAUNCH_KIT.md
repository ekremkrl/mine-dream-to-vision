# MINE — Dream to Vision · Launch Kit (`v3.5.1 · visionbymine.com`)

This turnkey checklist covers **Chrome Web Store publication**, **Cookie-Free Funnel Analytics activation**, and **Ready-to-Post Viral Launch Copy** for **`https://visionbymine.com/`**.

---

## 1. Custom Domain (`visionbymine.com`) — CONNECTED!

- `public/CNAME` → `visionbymine.com`
- `.github/workflows/deploy.yml` → `npx vite build --base=/`
- `index.html` canonical & OG/Twitter cover → `https://visionbymine.com/og-cover.jpg`
- Reels / Wrapped / Before-After watermarks → `visionbymine.com`
- Chrome Extension `v1.0.3` → authorized on `https://visionbymine.com/*`, `https://www.visionbymine.com/*`, and `https://ekremkrl.github.io/mine-dream-to-vision/*`

---

## 2. Chrome Web Store Publication (10 Minutes · \$5 One-Time Dev Fee)

1. Build a fresh production extension ZIP (zero `localhost`, 24 regional Pinterest domains including `.com.br`, `visionbymine.com` + `github.io` bridge, EN + TR `_locales`, `OffscreenCanvas` compression, strict MIME/URL/sender security, working `QUOTA_EXCEEDED` → Open MINE):
   ```bash
   npm run pack:extension
   ```
   Output file: `dist-extension/mine-pinterest-extension-v1.0.3.zip`.

2. Go to [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), pay the one-time \$5 registration fee, and click **New Item** → upload `dist-extension/mine-pinterest-extension-v1.0.3.zip`.

3. Copy-paste store listing fields:
   - **Category:** Productivity (or Lifestyle)
   - **Homepage / Support URL:** `https://visionbymine.com/`
   - **Privacy Policy URL:** `https://visionbymine.com/privacy.html`
   - **Single Purpose Description:**
     > Adds a one-click "+ Add to MINE" button on Pinterest images so users can save visual inspiration directly into their local MINE — Dream to Vision board without copying URLs.
   - **Permission Justifications:**
     - `storage`: Temporarily buffers queued Pinterest pin thumbnails and titles locally in `chrome.storage.local` until the MINE web tab acknowledges receipt and clears them.
     - `https://*.pinimg.com/*`: Fetches the selected pin image bytes inside the service worker and compresses them locally via `OffscreenCanvas` so pins stay permanently available offline inside the user's MINE board.
     - Content scripts on `pinterest.*` & `visionbymine.com`: Renders the "+ Add to MINE" hover button on Pinterest pins and transfers queued pins cleanly to the open MINE tab via same-origin `postMessage`.
   - **Data Usage Disclosure:** Select **Does not collect or transmit any personal user data** (everything stays 100% on-device).

4. **Flip the Live Button in 1 Line:** Once Google approves the listing, paste the Chrome Web Store URL into `VITE_CHROME_WEB_STORE_URL` (GitHub Actions secret/var) or `src/config/launch.ts` (`chromeWebStoreUrl`). The `"Chrome Web Store · Yakında"` pill inside Pinterest Studio automatically turns into a live **`Chrome'a Ekle`** install button!

---

## 3. Cookie-Free 5-Event Funnel Analytics (\$0)

MINE already instruments all core funnel & viral events in `src/utils/telemetry.ts` with **zero cookies and zero PII**:
- `board_started`, `first_photo_added`, `self_sealed`, `exported_output`, `capsule_sealed`
- `ai_cutout_used`, `layout_link_shared`, `layout_link_imported`, `voice_mantra_recorded`

**Inspect locally anytime:** Open DevTools Console on MINE and run `window.__mineFunnel()`.

**Turn on live cloud dashboard (Plausible / self-hosted):**
1. Add `visionbymine.com` in Plausible (or self-hosted Plausible/Umami).
2. Add GitHub Actions repository variable `VITE_PLAUSIBLE_DOMAIN=visionbymine.com` (and add `https://plausible.io` to `connect-src` in `index.html` CSP).
3. Zero code changes needed — events begin flowing immediately!

---

## 4. Ready-to-Post Viral Launch Copy (New Year Peak)

### TikTok / Instagram Reels Hook (TR — 15sn Creation Time-Lapse Videosuyla)
> **Üst Yazı:** 2027 vision board’umu Canva’yla uğraşmadan 3 dakikada yaptım (ve ücretsiz 🤯)
> **Açıklama:** Makasla kesip yapıştır, AI ile kendini saç kenarına kadar panonun ortasına oturt, kendi sesinle 30sn olumlama kaydet, 12 aylık planını çıkar ve 2028’e kadar kriptografik balmumu mühürlü mektup yaz 💌 Üyelik yok, ücret yok, %100 cihazında. Link bio’da → visionbymine.com 👆 #visionboard2027 #2027hedefleri #manifestation #visionbymine

### WhatsApp / Arkadaş Grubu Mesajı (TR)
> Selamlar, yılbaşı gelmeden ücretsiz ve reklamsız bir vision board stüdyosu yaptım: fotoğrafları makasla/yırtık kağıtla kesebiliyorsun, AI ile kendini direkt panonun ortasına koyabiliyorsun, 12 aylık plan + gerçek gökyüzü + 2028’e kadar mühürlü gelecek mektubu + Reels yapım videosu çıkarıyor ✨ Hesap açmadan direkt telefondan/PC’den deneyebilirsiniz: https://visionbymine.com

### Product Hunt / X / Reddit Launch Post (EN)
> **Title:** MINE — Free, private Vision Board Studio with on-device AI portrait cutout, 12-month plan, voice affirmations & cryptographic time capsule
> **Body:** Built a 100% free, zero-login, on-device Vision Board Studio ahead of New Year's:
> - Hand-cut photos with scissors/torn paper/shapes + **on-device AI portrait matting** (Apache-2.0 MODNet, never leaves your browser)
> - **Shareable layout links** (zero server — private photos stay on your device while friends start from your exact aesthetic)
> - **30s Voice Affirmation** playback inside 60s Mind Movie & Daily Ritual
> - **Real H.264 MP4 Creation Time-Lapse** for Reels/TikTok
> - **Real BLS12-381 Timelock + AES-256-GCM Time Capsule** sealed until next year
> Try it live (no signup): https://visionbymine.com
