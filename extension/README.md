# MINE — Save Pinterest to Vision Board (Chrome Extension)

Pinterest'te beğendiğin herhangi bir fotoğrafın üzerine geldiğinde **sol üst köşede** **`+ MINE'a Ekle`** (`+ Add to MINE`) butonu çıkarır ve tek tıkla görseli 1280px optimize yüksek çözünürlükte, **%100 cihaz içi ve çevrimdışı kalıcı** olarak **MINE — Dream to Vision** panona aktarır.

- **Global & Çok Dilli:** `_locales/en` (varsayılan) + `_locales/tr` ve 23 bölgesel Pinterest alan adı (`pinterest.com`, `co.uk`, `de`, `fr`, `ca`, `es`, `it`, `jp`, `com.au` vb.).
- **Sıfır sunucu, sıfır üyelik, sıfır takip:** Görseller yalnızca kendi tarayıcının içinde (`OffscreenCanvas` sıkıştırmalı `chrome.storage.local` + same-origin `postMessage`) MINE sekmesine taşınır.
- **Minimal CWS izinleri:** Yalnızca `storage` + `https://*.pinimg.com/*` + `https://ekremkrl.github.io/mine-dream-to-vision/*` (`localhost` izni yoktur).

---

## 10 Saniyede Bilgisayarında Hemen Dene (Geliştirici Modu)

1. Chrome (veya Brave / Edge / Arc) adres çubuğuna yaz: `chrome://extensions`
2. Sağ üstteki **Geliştirici modu (Developer mode)** anahtarını aç.
3. Sol üstteki **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıkla ve **`extension/`** klasörünü seç.
4. [pinterest.com](https://www.pinterest.com) adresine gir, herhangi bir fotoğrafın üzerine gel ve **sol üstte** çıkan **`+ MINE'a Ekle`** butonuna tıkla!

---

## Chrome Web Store'da Yayınlama (Tek Seferlik $5 Geliştirici Hesabı)

1. CWS-ready paketi üret:
   ```bash
   npm run pack:extension
   ```
   Bu komut `dist-extension/mine-pinterest-extension-v1.0.1.zip` dosyasını üretir.
2. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → **New Item** → `mine-pinterest-extension-v1.0.1.zip` dosyasını yükle.
3. **Store Listing & Privacy Formu (Kopyala-Yapıştır Hazır):**
   - **Kategori:** Productivity / Lifestyle
   - **Gizlilik Politikası URL:** `https://ekremkrl.github.io/mine-dream-to-vision/#privacy`
   - **Single Purpose:** "Adds a one-click '+ Add to MINE' overlay button on Pinterest images so users can transfer photos they select directly into their local MINE Vision Board Studio."
   - **Permissions Justification:**
     - `storage`: Temporarily queues user-selected compressed images locally in `chrome.storage.local` if the MINE Studio tab is closed, and clears each item immediately once delivered.
     - `https://*.pinimg.com/*`: Fetches only the specific Pinterest image clicked by the user inside the local extension service worker so it can be embedded offline on the user's Vision Board.
     - `https://ekremkrl.github.io/mine-dream-to-vision/*`: Delivers clicked/queued images directly to the user's open MINE Studio tab via same-origin `postMessage`.
4. **Submit for review** — inceleme genelde **24–72 saat** içinde onaylanır.
