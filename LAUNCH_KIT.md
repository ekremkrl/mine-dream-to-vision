# MINE — Dream to Vision · Launch Kit (`v3.5.1`)

This turnkey checklist covers **Custom Domain setup**, **Chrome Web Store publication**, **Cookie-Free Funnel Analytics activation**, and **Ready-to-Post Viral Launch Copy**.

> **CRITICAL LAUNCH ORDER:** Always buy and connect your **Custom Domain FIRST** (Step 1), add your custom domain alongside `ekremkrl.github.io` in `extension/manifest.json` & `extension/background.js`, rebuild `npm run pack:extension`, and **ONLY THEN** submit the ZIP to Chrome Web Store (Step 2). Publishing to CWS before adding your custom domain breaks the live bridge until a second CWS review clears!

---

## 1. Custom Domain Setup FIRST (5 Minutes · ~\$10–15/yr)

Recommended short domains: `minevision.app`, `usemine.app`, `mineboard.app`, `dreamtovision.app`.

1. At your registrar (Cloudflare / Namecheap / Porkbun), add **4 A records** for `@` pointing to GitHub Pages:
   - `185.199.108.153`
   - `185.199.109.153`
   - `185.199.110.153`
   - `185.199.111.153`
   And one **CNAME** for `www` → `ekremkrl.github.io`.
2. In GitHub repo **Settings → Pages → Custom domain**, enter your domain (e.g. `minevision.app`) and enable **Enforce HTTPS**.
3. Add `public/CNAME` containing your domain (`minevision.app`), set `VITE_PUBLIC_APP_URL=https://minevision.app/`, and switch the build `--base=/` in `.github/workflows/deploy.yml`.
4. Add `"https://minevision.app/*"` to `extension/manifest.json` (`host_permissions` & `content_scripts[1].matches`) and `extension/background.js` (`MINE_TAB_PATTERNS`, `MINE_STUDIO_URL`, `isAllowedMineStudioUrl`) before packing the CWS ZIP.

---

## 2. Chrome Web Store Publication (10 Minutes · \$5 One-Time Dev Fee)

1. Build a fresh production extension ZIP (already verified clean: zero `localhost`, 24 regional Pinterest domains including `.com.br`, EN + TR `_locales`, `OffscreenCanvas` compression, strict MIME/URL/sender security, working `QUOTA_EXCEEDED` → Open MINE):
   ```bash
   npm run pack:extension
   ```
   Output file: `dist-extension/mine-pinterest-extension-v1.0.2.zip`.

2. Go to [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), pay the one-time \$5 registration fee, and click **New Item** → upload `dist-extension/mine-pinterest-extension-v1.0.2.zip`.

3. Copy-paste store listing fields:
   - **Category:** Productivity (or Lifestyle)
   - **Homepage / Support URL:** Your custom domain (or `https://ekremkrl.github.io/mine-dream-to-vision/`)
   - **Privacy Policy URL:** `https://<your-domain>/#privacy`
   - **Single Purpose Description:**
     > Adds a one-click "+ Add to MINE" button on Pinterest images so users can save visual inspiration directly into their local MINE — Dream to Vision board without copying URLs.
   - **Permission Justifications:**
     - `storage`: Temporarily buffers queued Pinterest pin thumbnails and titles locally in `chrome.storage.local` until the MINE web tab acknowledges receipt and clears them.
     - `https://*.pinimg.com/*`: Fetches the selected pin image bytes inside the service worker and compresses them locally via `OffscreenCanvas` so pins stay permanently available offline inside the user's MINE board.
     - Content scripts on `pinterest.*` & MINE origin: Renders the "+ Add to MINE" hover button on Pinterest pins and transfers queued pins cleanly to the open MINE tab via same-origin `postMessage`.
   - **Data Usage Disclosure:** Select **Does not collect or transmit any personal user data** (everything stays 100% on-device).

4. **Flip the Live Button in 1 Line:** Once Google approves the listing, paste the Chrome Web Store URL into `VITE_CHROME_WEB_STORE_URL` (GitHub Actions secret/var) or `src/config/launch.ts` (`chromeWebStoreUrl`). The `"Chrome Web Store · Yakında"` pill inside Pinterest Studio automatically turns into a live **`Chrome'a Ekle`** install button!

---

## 3. Cookie-Free 5-Event Funnel Analytics (\$0)

MINE already instruments all core funnel & viral events in `src/utils/telemetry.ts` with **zero cookies and zero PII**:
- `board_started`, `first_photo_added`, `self_sealed`, `exported_output`, `capsule_sealed`
- `ai_cutout_used`, `layout_link_shared`, `layout_link_imported`, `voice_mantra_recorded`

**Inspect locally anytime:** Open DevTools Console on MINE and run `window.__mineFunnel()`.

**Turn on live cloud dashboard (Plausible / self-hosted):**
1. Add your domain in Plausible (or self-hosted Plausible/Umami).
2. Add GitHub Actions repository variable `VITE_PLAUSIBLE_DOMAIN=minevision.app` (and add `https://plausible.io` to `connect-src` in `index.html` CSP).
3. Zero code changes needed — events begin flowing immediately!

---

## 4. Ready-to-Post Viral Launch Copy (New Year Peak)

### TikTok / Instagram Reels Hook (TR — 15sn Creation Time-Lapse Videosuyla)
> **Üst Yazı:** 2027 vision board’umu Canva’yla uğraşmadan 3 dakikada yaptım (ve ücretsiz 🤯)
> **Açıklama:** Makasla kesip yapıştır, AI ile kendini saç kenarına kadar panonun ortasına oturt, kendi sesinle 30sn olumlama kaydet, 12 aylık planını çıkar ve 2028’e kadar kriptografik balmumu mühürlü mektup yaz 💌 Üyelik yok, ücret yok, %100 cihazında. Link bio’da 👆 #visionboard2027 #2027hedefleri #manifestation #minevision

### WhatsApp / Arkadaş Grubu Mesajı (TR)
> Selamlar, yılbaşı gelmeden ücretsiz ve reklamsız bir vision board stüdyosu yaptım: fotoğrafları makasla/yırtık kağıtla kesebiliyorsun, AI ile kendini direkt panonun ortasına koyabiliyorsun, 12 aylık plan + gerçek gökyüzü + 2028’e kadar mühürlü gelecek mektubu + Reels yapım videosu çıkarıyor ✨ Hesap açmadan direkt telefondan/PC’den deneyebilirsiniz: https://ekremkrl.github.io/mine-dream-to-vision/

### Product Hunt / X / Reddit Launch Post (EN)
> **Title:** MINE — Free, private Vision Board Studio with on-device AI portrait cutout, 12-month plan, voice affirmations & cryptographic time capsule
> **Body:** Built a 100% free, zero-login, on-device Vision Board Studio ahead of New Year's:
> - Hand-cut photos with scissors/torn paper/shapes + **on-device AI portrait matting** (6.6 MB Apache-2.0 MODNet, never leaves your browser)
> - **Shareable layout links** (zero server — private photos stay on your device while friends start from your exact aesthetic)
> - **30s Voice Affirmation** playback inside 60s Mind Movie & Daily Ritual
> - **Real H.264 MP4 Creation Time-Lapse** for Reels/TikTok
> - **Real BLS12-381 Timelock + AES-256-GCM Time Capsule** sealed until next year
> Try it live (no signup): https://ekremkrl.github.io/mine-dream-to-vision/
