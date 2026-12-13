# MINE Edge Worker (`api.visionbymine.com` — $0 / 100.000 istek/gün)

Bu küçük Cloudflare Worker, yılbaşı trafiğinde MINE'ın 3 harici tekil kırılma noktasını (SPOF) sıfır maliyetle tamamen ortadan kaldırır:

1. **`GET /pin-resolve?url=https://pin.it/...`** — Mobil Pinterest kısa linklerini (`pin.it`) doğrudan sunucu yönlendirmesiyle ~30 ms'de çözer (**Microlink'in 50 istek/gün limitini kaldırır**).
2. **`GET /pin-img?url=https://i.pinimg.com/...`** — Yalnızca doğrulanmış `pinimg.com` görsellerini Cloudflare Edge Cache (24 saat) + `visionbymine.com` CORS başlığıyla taşır (**`wsrv.nl` limitini kaldırır**).
3. **`GET /pin-meta?path=...`** — Pinterest pano/pin JSON yanıtlarını 15 dakika Cloudflare Edge Cache'te tutar; tekil pinde `pidgets` kesilirse otomatik `og:image` yedeğine düşer.
4. **`GET /drand/:round`** — Zaman Kapsülü için League of Entropy Quicknet 5. yedek aynası (geçmiş turlar 1 yıl cache'lenir).

---

## 3 Dakikada Ücretsiz Yayına Alma

1. [dash.cloudflare.com](https://dash.cloudflare.com) adresinde ücretsiz hesap aç.
2. Bilgisayarında `worker/` klasöründe tek komut çalıştır:
   ```bash
   npx wrangler login
   npx wrangler deploy
   ```
   Cloudflare sana `https://mine-edge.<kullanici>.workers.dev` adresini verir (istersen Cloudflare DNS üzerinden `api.visionbymine.com` alt alan adına da bağlayabilirsin).
3. GitHub repo → **Settings → Secrets and variables → Actions → Variables** bölümüne yeni bir değişken ekle:
   - **Name:** `VITE_EDGE_PROXY_URL`
   - **Value:** `https://mine-edge.<kullanici>.workers.dev` (veya `https://api.visionbymine.com`)
4. GitHub Actions → **Deploy MINE to GitHub Pages → Run workflow** butonuna tıkla.
   - Uygulama artık ilk önce kendi Cloudflare Edge Worker'ını kullanır; Worker'a ulaşılamazsa mevcut doğrudan uçlara otomatik yedek düşer!

---

## Otomatik Web Push Bildirimlerini Aktifleştirme ($0 — Cloudflare KV + VAPID)

1. Cloudflare Dashboard → **Storage & Databases → KV → Create a namespace** → adına **`MINE_PUSH_KV`** de, çıkan 32 karakterlik **ID**'yi `worker/wrangler.toml` içine ekle:
   ```toml
   [[kv_namespaces]]
   binding = "PUSH_KV"
   id = "<32-karakter-kv-id>"
   ```
2. Cloudflare Dashboard → **Workers & Pages → `mine-edge` → Settings → Variables and Secrets** bölümüne 2 gizli değişken ekle:
   - `VAPID_PUBLIC_KEY` (Type: Text veya Secret — 65 byte P-256 base64url)
   - `VAPID_PRIVATE_KEY` (Type: Secret — 32 byte P-256 base64url)
3. Deploy sonrası `https://mine-edge.<hesap>.workers.dev/health` yanıtında `"pushReady": true` görünür ve saatlik Cron (`0 * * * *`) 5 bildirim türünü (Günlük Astroloji, Yeni/Dolunay, Ay Başı, Vizyon Ritüeli, Zaman Kapsülü) otomatik göndermeye başlar!

