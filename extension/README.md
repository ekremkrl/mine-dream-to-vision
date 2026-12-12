# MINE — Pinterest'ten Vision Board'a Ekle (Chrome Eklentisi)

Pinterest'te beğendiğin herhangi bir fotoğrafın üzerine geldiğinde **`+ MINE'a Ekle`** (`+ Add to MINE`) butonu çıkarır ve tek tıkla görseli yüksek çözünürlükte, **%100 cihaz içi ve çevrimdışı kalıcı** olarak **MINE — Dream to Vision** panona aktarır.

- **Sıfır sunucu, sıfır üyelik, sıfır takip:** Görseller yalnızca kendi tarayıcının içinde (`chrome.storage.local` + same-origin `postMessage`) MINE sekmesine taşınır.
- **Canlı sekme + kuyruk modu:** MINE açıksa görsel anında panona düşer; kapalıysa kuyruğa eklenir ve MINE'ı açtığın saniye otomatik aktarılır.
- **Minimal izinler:** Yalnızca `storage` izni + Pinterest ve MINE alan adları.

---

## 10 Saniyede Bilgisayarında Hemen Dene (Ücretsiz — Geliştirici Modu)

1. Chrome (veya Brave / Edge / Arc) adres çubuğuna şunu yaz: `chrome://extensions`
2. Sağ üstteki **Geliştirici modu (Developer mode)** anahtarını aç.
3. Sol üstteki **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıkla.
4. Bu projedeki **`extension/`** klasörünü seç.
5. [pinterest.com](https://www.pinterest.com) adresine gir, herhangi bir fotoğrafın üzerine gel ve sağ üstte çıkan **`+ MINE'a Ekle`** butonuna tıkla!

---

## Chrome Web Store'da Yayınlama (Tek Seferlik $5 Geliştirici Hesabı)

1. Paketi oluştur:
   ```bash
   npm run pack:extension
   ```
   Bu komut proje içinde temiz `dist-extension/mine-pinterest-extension-v1.0.0.zip` dosyasını üretir.
2. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) adresine gir ve tek seferlik **$5** geliştirici kaydını tamamla.
3. **New Item** → `dist-extension/mine-pinterest-extension-v1.0.0.zip` dosyasını yükle.
4. **Store Listing** bilgileri:
   - **Ad:** `MINE — Pinterest'ten Vision Board'a Ekle`
   - **Kategori:** Productivity / Lifestyle
   - **Gizlilik Politikası URL:** `https://ekremkrl.github.io/mine-dream-to-vision/#privacy`
   - **Single Purpose:** "Adds a one-click '+ Add to MINE' button on Pinterest images to transfer user-selected photos directly into their local MINE Vision Board Studio."
   - **Host permissions justification:**
     - `*.pinterest.com`: Inject the '+ Add to MINE' overlay button on Pin cards.
     - `*.pinimg.com`: Fetch the user-clicked Pin image inside the local extension service worker so it embeds cleanly offline on the user's Vision Board.
     - `ekremkrl.github.io/mine-dream-to-vision/*`: Deliver queued/clicked images directly to the user's open MINE Studio tab.
5. **Submit for review** — inceleme genelde **24–72 saat** içinde onaylanır.
