# MINE v4.0 — Supabase EU (Frankfurt) Kurulum Rehberi

Bu klasör `feat/v4-cloud-accounts` dalında geliştirilen **isteğe bağlı bulut hesabı ve cihazlar arası eşitleme** altyapısını içerir. `VITE_SUPABASE_URL` ve `VITE_SUPABASE_ANON_KEY` tanımlı değilse uygulama tamamen üyeliksiz (local-first) modda sıfır hata ile çalışır.

## 3 Dakikada Kurulum

1. **Supabase EU Projesi Oluştur:**
   - [supabase.com](https://supabase.com) → **New Project**
   - Region: **EU Central (Frankfurt)** (KVKK/GDPR uyumu için)
2. **Veritabanı + Private Storage + RLS Migrasyonunu Çalıştır:**
   - Supabase Dashboard → **SQL Editor** → **New Query**
   - `supabase/migrations/001_v4_cloud_accounts.sql` içeriğini yapıştırıp **Run**’a bas.
3. **Auth Ayarları (Supabase Dashboard → Authentication):**
   - **URL Configuration:** Site URL `https://visionbymine.com/`, Redirect URLs içine `https://visionbymine.com/` ve test için `http://localhost:5173/` ekle.
   - **Providers → Google:** İsteğe bağlı olarak Google OAuth’u aç (mobilde tek tık giriş ve saatlik SMTP limitini aşmak için önerilir).
   - **Providers → Email:** Lansman öncesi testte saatlik 2–4 mail sınırına takılmamak için özel SMTP (Resend/Postmark) ekle veya test ortamında *Confirm email*’i kapat.
4. **Tek Tık Hesap Silme Edge Function’ını Yayınla (KVKK/GDPR):**
   ```bash
   supabase functions deploy delete-account
   ```
5. **Ortam Değişkenlerini Tanımla (yalnızca public istemci anahtarları):**
   - Lokal geliştirme (`.env.local`) veya staging preview ortamı:
     ```env
     VITE_SUPABASE_URL=https://<project-ref>.supabase.co
     VITE_SUPABASE_ANON_KEY=<publishable-anon-key>
     ```
   - `service_role` anahtarını **asla** frontend’e veya repoya koyma.
