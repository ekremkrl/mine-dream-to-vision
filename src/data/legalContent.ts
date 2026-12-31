/**
 * Single source for the in-app legal texts (LegalModal). `public/privacy.html` and `public/terms.html`
 * carry the same sections; tests keep TR/EN scope and the static pages in sync.
 * Plain-language description of real data flows; this is not a certificate of legal compliance.
 */
export interface LegalText {
  tr: string;
  en: string;
}

export interface LegalSection {
  id: string;
  title: LegalText;
  paragraphs: { tr: string[]; en: string[] };
  items?: { label: LegalText; text: LegalText }[];
}

export const LEGAL_CONTACT = "minedreamtovision@gmail.com";
/** Data controller identity, shown in LegalModal and both static legal pages. */
export const LEGAL_CONTROLLER: LegalText = {
  tr: "MINE — Dream to Vision (Ekrem Korlu — Bireysel Geliştirici, İstanbul, Türkiye)",
  en: "MINE — Dream to Vision (Ekrem Korlu — Individual Developer, Istanbul, Türkiye)",
};
export const LEGAL_UPDATED: LegalText = { tr: "30 Aralık 2026", en: "December 30, 2026" };

export const PRIVACY_SECTIONS: readonly LegalSection[] = [
  {
    id: "overview",
    title: { tr: "1. Kısaca: cihazında çalışan bir stüdyo", en: "1. In short: a studio that runs on your device" },
    paragraphs: {
      tr: ["MINE’ı kullanmak için hesap açman gerekmez. Panoların, fotoğrafların, Aylık Planın, Astroloji için girdiğin doğum bilgilerin, ses notların ve Zaman Kapsülün varsayılan olarak yalnızca bu tarayıcının depolama alanında (IndexedDB / localStorage) tutulur. Reklam SDK’sı veya takip çerezi kullanmayız.", "İsteğe bağlı Bulut Hesabı ayrı bir özelliktir ve şu an henüz duyurulmamış, sınırlı bir önizlemedir; uygulamada varsayılan olarak görünmez ve özel bir bağlantıyla etkinleştirilir. Bulut Hesabı açmadığın sürece pano içeriklerin sunucularımıza gönderilmez."],
      en: ["You don’t need an account to use MINE. By default your boards, photos, Monthly Plan, the birth details you enter for Astrology, voice notes and Time Capsule are kept only in this browser’s storage (IndexedDB / localStorage). We don’t use advertising SDKs or tracking cookies.", "The optional Cloud Account is a separate feature and currently an unannounced, limited preview; it is hidden in the app by default and turned on through a dedicated link. Unless you open a Cloud Account, your board content is not sent to our servers."],
    },
  },
  {
    id: "device",
    title: { tr: "2. Cihazındaki veriler ve kalıcılık", en: "2. Data on your device and how long it lasts" },
    paragraphs: {
      tr: ["Tarayıcılar yerel verileri kendi kurallarına göre silebilir. Örneğin iOS/iPadOS Safari, bir süre ziyaret edilmeyen sitelerin verilerini temizleyebilir; Ana Ekrana eklenen uygulamalarda da kalıcılık garanti edilmez. Bu nedenle önemli panoların için düzenli olarak .mine.json yedeği indirmeni öneririz.", "MINE ayrıca cihazında basit yerel kullanım sayaçları ile son kullanım zamanını (mine_funnel_v1) ve tercihlerini saklar. Bu zaman bilgisi cihazından çıkmaz. Panolarım menüsündeki “Bu Cihazdaki Tüm Yaptıklarımı Sil” pano içeriklerini, bu sayaçları ve son kullanım zamanını siler; tercihler dahil tüm yerel verileri ise tarayıcının site ayarlarından tamamen temizleyebilirsin."],
      en: ["Browsers may delete local data according to their own rules. For example, iOS/iPadOS Safari may clear data for sites you haven’t visited for a while, and persistence is not guaranteed for Home Screen apps either. Please download a .mine.json backup of important boards regularly.", "MINE also keeps simple local usage counters with the time of last use (mine_funnel_v1) and your preferences on your device. That time never leaves your device. “Delete All My Data on This Device” in My Boards deletes your board content, these counters and the time of last use; you can erase all local data, including preferences, from your browser’s site settings."],
    },
  },
  {
    id: "capsule",
    title: { tr: "3. Zaman Kapsülü", en: "3. Time Capsule" },
    paragraphs: {
      tr: ["Mühürlü bir mektup, kaydedilmeden önce cihazında AES-256-GCM ile şifrelenir; anahtar, herkese açık League of Entropy (drand Quicknet) zaman kilidine ve seçtiysen parolana bağlanır. Mühürlüyken düz metin ne cihaz depolamasında ne .mine.json yedeğinde ne de Bulut Hesabı eşitlemesinde bulunur. Mektubu açtıktan sonra okunabilir metin cihazında saklanır; Bulut Hesabı kullanıyorsan açılmış mektup da panonla birlikte eşitlenir."],
      en: ["A sealed letter is encrypted on your device with AES-256-GCM before it is saved; the key is bound to a public League of Entropy (drand Quicknet) timelock and, if you choose, your passcode. While sealed, no plaintext exists in device storage, in .mine.json backups or in Cloud Account sync. After you open the letter, the readable text is stored on your device; if you use a Cloud Account, the opened letter is synced with your board."],
    },
  },
  {
    id: "cloud",
    title: { tr: "4. İsteğe bağlı Bulut Hesabı (sınırlı önizleme)", en: "4. Optional Cloud Account (limited preview)" },
    paragraphs: {
      tr: ["Bulut Hesabı açarsan kullanıcı adın, e-posta adresin ve eşitlediğin çalışma alanın (panolar, yüklediğin fotoğraflar, Aylık Plan, Astroloji için girdiğin doğum bilgileri ve şifreli mühürlü kapsüller dahil) Supabase altyapısında, AB içinde İrlanda (eu-west-1) bölgesinde barındırılan bir veritabanında ve özel depolama alanında tutulur. Erişim, satır düzeyi güvenlik (RLS) kurallarıyla yalnızca kendi oturumuna sınırlanır.", "Hesap penceresinden Bulut Hesabını silebilirsin. Silme işlemi; buluttaki fotoğrafları, çalışma alanını, profilini ve hesap kaydını kaldırır. Uygulama başarı mesajını yalnızca sunucu tüm adımların tamamlandığını doğruladığında gösterir; bir adım başarısız olursa hesabın silinmemiş sayılır ve yeniden deneyebilirsin. Bu cihazda kayıtlı panoların silme işleminden etkilenmez."],
      en: ["If you open a Cloud Account, your username, email address and synced workspace (including boards, uploaded photos, Monthly Plan, the birth details you entered for Astrology and encrypted sealed capsules) are stored in a database and private storage hosted on Supabase infrastructure in the Ireland (eu-west-1) region of the EU. Row-level security (RLS) rules limit access to your own signed-in session.", "You can delete your Cloud Account from the Account window. Deletion removes your cloud photos, workspace, profile and the account record. The app shows a success message only after the server confirms every step; if a step fails, your account is treated as not deleted and you can try again. Boards saved on this device are not affected."],
    },
  },
  {
    id: "services",
    title: { tr: "5. Üçüncü taraf servisler", en: "5. Third-party services" },
    paragraphs: {
      tr: ["Tarayıcın aşağıdaki servislerle yalnızca belirtilen durumlarda iletişim kurar. Bu servisler, isteği karşılarken IP adresi ve tarayıcı bilgisi gibi standart bağlantı verilerini görebilir."],
      en: ["Your browser contacts the following services only in the situations described. While handling a request, these services can see standard connection data such as your IP address and browser details."],
    },
    items: [
      { label: { tr: "Barındırma (GitHub Pages)", en: "Hosting (GitHub Pages)" }, text: { tr: "Sitenin dosyalarını sunar; sağlayıcı standart erişim kayıtları tutabilir.", en: "Serves the site’s files; the provider may keep standard access logs." } },
      { label: { tr: "Google Fonts", en: "Google Fonts" }, text: { tr: "Yazı tiplerini yükler.", en: "Loads typefaces." } },
      { label: { tr: "Pexels", en: "Pexels" }, text: { tr: "İlham galerisinde ve şablonlarda gösterilen görselleri yükler.", en: "Loads the images shown in the inspiration gallery and templates." } },
      { label: { tr: "Pinterest bağlantısı ve görsel köprüsü (MINE kenar sunucusu, widgets.pinterest.com, wsrv.nl, api.microlink.io)", en: "Pinterest import and image bridge (MINE edge worker, widgets.pinterest.com, wsrv.nl, api.microlink.io)" }, text: { tr: "Yalnızca bir Pinterest bağlantısı yapıştırdığında veya örnek bir panoyu açtığında, herkese açık pin görsellerini cihazına getirmek için kullanılır. Yapıştırdığın bağlantı bu servislere iletilir. Pinterest dışındaki özel görsel bağlantıları bu aracılara gönderilmez.", en: "Used only when you paste a Pinterest link or open an example board, to bring public pin images to your device. The link you paste is passed to these services. Non-Pinterest image links are not sent to these intermediaries." } },
      { label: { tr: "League of Entropy (drand)", en: "League of Entropy (drand)" }, text: { tr: "Açılış gününde herkese açık zaman kilidi imzasını almak için sorgulanır. Mektubun gönderilmez.", en: "Queried on unlock day to fetch the public timelock signature. Your letter is not sent." } },
      { label: { tr: "Hugging Face (huggingface.co, hf.co)", en: "Hugging Face (huggingface.co, hf.co)" }, text: { tr: "Yalnızca Akıllı Portre Kesimi’ni başlattığında açık kaynaklı Xenova/modnet modelini tarayıcı önbelleğine indirmek için kullanılır. Kesim cihazında yapılır, fotoğrafın yüklenmez.", en: "Used only when you start AI Portrait Cutout, to download the open-source Xenova/modnet model into your browser cache. Cutout runs on your device; your photo is not uploaded." } },
      { label: { tr: "Web3Forms (api.web3forms.com)", en: "Web3Forms (api.web3forms.com)" }, text: { tr: "Öneri formunu gönderdiğinde mesajın, kategori, uygulama dili, ekran ölçüsü ve yazdıysan iletişim bilgin; erken erişim listesine katıldığında e-postan, seçtiğin plan ilgisi, dil ve giriş kaynağı iletilir. Panoların ve fotoğrafların eklenmez.", en: "When you send the feedback form: your message, category, app language, screen size and optional contact; when you join the early-access list: your email, selected plan interest, language and entry source. Boards and photos are not included." } },
      { label: { tr: "PostHog Cloud EU (etkinse)", en: "PostHog Cloud EU (when enabled)" }, text: { tr: "Doğrudan veya IP ve çerez iletmeyen MINE kenar sunucusu üzerinden gönderilen çerezsiz, kişi profili oluşturmayan ve IP adresinin saklanmamasını isteyen ($ip: null) toplu kullanım ölçümleri. Fotoğraf, not, doğum tarihi veya mektup içeriği gönderilmez; tam URL’ler yerine yalnızca izin verilen kampanya etiketleri (utm_source, utm_medium, utm_campaign) eklenebilir. Açılış ölçümüne, bu tarayıcıdaki önceki kullanımdan bu yana geçen sürenin kaba aralığı (örneğin aynı gün, ertesi gün, 7 gün ve üzeri) ile cihazda kayıtlı çalışma olup olmadığı (evet/hayır) eklenir; tarih veya kalıcı kimlik gönderilmez.", en: "Cookieless aggregate usage metrics, sent directly or through the MINE edge worker (which does not forward IP or cookies), without person profiles, sent with a request not to store the IP address ($ip: null). No photos, notes, birth dates or letter content; instead of full URLs, only allowlisted campaign tags (utm_source, utm_medium, utm_campaign) may be attached. The app-open metric includes a rough range for the time since this browser last used MINE (for example same day, next day, 7 days or more) and whether saved work exists on the device (yes/no); no date or persistent identifier is sent." } },
      { label: { tr: "Web Push bildirimleri (Cloudflare Workers & KV)", en: "Web Push notifications (Cloudflare Workers & KV)" }, text: { tr: "Yalnızca bildirimleri açtığında; tarayıcının bildirim adresi ve anahtarları, dil, saat dilimi, tercih edilen saat, seçtiğin bildirim türleri ve açtıysan Güneş/Yükselen burç kodun ile kapsül açılış tarihin saklanır. Doğum tarihin, fotoğrafların ve mektup içeriğin gönderilmez. Uygulama içinden kapattığında kaydın silinir; aksi halde push servisi aboneliğin geçersiz olduğunu bildirdiğinde (404/410) veya en geç 365 gün sonra silinir.", en: "Only if you turn notifications on: your browser’s push endpoint and keys, language, time zone, preferred hour, chosen notification types and, if enabled, your Sun/Rising sign codes and capsule unlock date are stored. Your birth date, photos and letter content are not sent. Turning notifications off in the app deletes the record; otherwise it is deleted when the push service reports the subscription as gone (404/410) or after 365 days at most." } },
      { label: { tr: "Supabase (yalnızca Bulut Hesabı)", en: "Supabase (Cloud Account only)" }, text: { tr: "Bulut Hesabı önizlemesi açık değilse tarayıcın Supabase’e bağlanmaz. Ayrıntılar 4. bölümde.", en: "If the Cloud Account preview is not enabled, your browser does not connect to Supabase. See section 4." } },
    ],
  },
  {
    id: "astrology",
    title: { tr: "6. Astroloji verileri", en: "6. Astrology data" },
    paragraphs: {
      tr: ["Gezegen konumları ve yorumlar cihazında hesaplanır. Girdiğin doğum tarihi, saati ve yeri panonla birlikte cihazında saklanır; Bulut Hesabı kullanıyorsan panonla birlikte eşitlenir ve .mine.json yedeklerine dahil edilir. Bildirimleri açarsan yalnızca Güneş/Yükselen burç kodun bildirim servisine gönderilir; doğum bilgilerin gönderilmez."],
      en: ["Planetary positions and reflections are calculated on your device. The birth date, time and place you enter are stored with your board on this device; if you use a Cloud Account they are synced with your board, and they are included in .mine.json backups. If you turn on notifications, only your Sun/Rising sign codes are sent to the notification service, not your birth details."],
    },
  },
  {
    id: "extension",
    title: { tr: "7. MINE Chrome eklentisi", en: "7. MINE Chrome extension" },
    paragraphs: {
      tr: ["Eklenti yalnızca “storage” iznini ister. Pinterest alan adlarında “+ MINE’a Ekle” düğmesini gösterir, visionbymine.com ile görselleri aktarmak için konuşur ve pin görsellerini indirmek için pinimg.com adreslerine erişir.", "Yalnızca bir pin üzerinde düğmeye tıkladığında o görselin bağlantısını ve başlığını okur. Görsel cihazında sıkıştırılır, visionbymine.com’a aktarılana kadar chrome.storage.local içinde (en fazla 7 MB) bekletilir ve aktarıldıktan sonra kuyruktan silinir. Açılır pencerede göstermek için son 12 pinin yalnızca küçük önizleme bağlantısı ve başlığı, yenileriyle değişene veya eklentiyi kaldırana kadar yerelde tutulur. Eklenti tarama geçmişi, çerez veya oturum bilgisi toplamaz ve verileri üçüncü taraf sunuculara göndermez. Eklenti Pinterest ile bağlantılı değildir."],
      en: ["The extension requests only the “storage” permission. It shows a “+ Add to MINE” button on Pinterest domains, talks to visionbymine.com to hand over images, and accesses pinimg.com to download pin images.", "It reads an image link and caption only when you click the button on a pin. The image is compressed on your device, queued in chrome.storage.local (up to 7 MB) until it is handed to visionbymine.com, then removed from the queue. For the popup, up to 12 recent Pinterest thumbnail URLs and titles are kept locally until replaced or until you uninstall the extension. The extension does not collect browsing history, cookies or session data and does not send data to third-party servers. The extension is not affiliated with Pinterest."],
    },
  },
  {
    id: "rights",
    title: { tr: "8. Kamera, mikrofon, yaş sınırı ve hakların", en: "8. Camera, microphone, age and your rights" },
    paragraphs: {
      tr: ["Kamera yalnızca “Kendini Ekle” adımında, mikrofon yalnızca isteğe bağlı ses notu kaydında istenir; işlem bitince erişim kapatılır. Ses notları cihazında saklanır.", "MINE 13 yaş ve üzeri (AEA’da yerel yasa gerektiriyorsa 16 yaş ve üzeri) kullanıcılar içindir. Verilerinle ilgili erişim, düzeltme veya silme talepleri dahil tüm soruların için minedreamtovision@gmail.com adresine yazabilirsin. Cihazında tutulan verilere biz erişemediğimiz için bunları yalnızca sen silebilir veya dışa aktarabilirsin."],
      en: ["The camera is requested only in “Add Yourself” and the microphone only when you record an optional voice note; access stops when you finish. Voice notes are stored on your device.", "MINE is intended for people aged 13 and over (16 and over in the EEA where local law requires). For any request about your data, including access, correction or deletion, email minedreamtovision@gmail.com. We cannot access data kept on your device, so only you can delete or export it."],
    },
  },
  {
    id: "retention",
    title: { tr: "9. Saklama süreleri ve yurt dışındaki servisler", en: "9. Retention and services outside Türkiye" },
    paragraphs: {
      tr: ["Cihazındaki veriler, sen silene ya da tarayıcın temizleyene kadar cihazında kalır. Bulut Hesabı verileri, hesabını silene kadar saklanır ve silme işleminde kaldırılır. Bildirim kaydı, bildirimleri kapattığında, abonelik geçersizleştiğinde veya en geç 365 gün sonra silinir. Öneri formu ve erken erişim mesajları Web3Forms aracılığıyla e-posta olarak bize ulaşır; talep edersen bizdeki kopyaları sileriz, Web3Forms’taki saklama ise onun politikasına tabidir.", "Bu politikada adı geçen servislerin bir kısmı Türkiye dışındaki sunucularda çalışır (örneğin GitHub Pages, Cloudflare, PostHog AB, Supabase, Web3Forms ve Hugging Face). Bu özellikleri kullandığında ilgili veriler bu servislerin sunucularında işlenebilir."],
      en: ["Data on your device stays there until you delete it or your browser clears it. Cloud Account data is kept until you delete your account and is removed during deletion. The notification record is deleted when you turn notifications off, when the subscription becomes invalid, or after 365 days at most. Suggestions and early-access messages reach us by email through Web3Forms; we delete our copies on request, while retention at Web3Forms follows its own policy.", "Some services named in this policy run on servers outside Türkiye (for example GitHub Pages, Cloudflare, PostHog EU, Supabase, Web3Forms and Hugging Face). When you use those features, the related data may be processed on their servers."],
    },
  },
];

export const TERMS_SECTIONS: readonly LegalSection[] = [
  {
    id: "scope",
    title: { tr: "1. Hizmet ve yaş sınırı", en: "1. The service and age limit" },
    paragraphs: {
      tr: ["MINE — Dream to Vision; hayal panosu, Aylık Plan, Astroloji, Zaman Kapsülü ve baskıya hazır tasarımlar sunan kişisel bir yaratıcılık stüdyosudur. Stüdyo, çoklu pano, Pinterest’ten içe aktarma, Aylık Plan, Astroloji, Zaman Kapsülü ve yerel dışa aktarma bugün ücretsizdir. Hizmeti kullanmak için en az 13 yaşında (AEA’da yerel yasa gerektiriyorsa 16 yaşında) olmalısın."],
      en: ["MINE — Dream to Vision is a personal creativity studio for vision boards, Monthly Plan, Astrology, Time Capsule and printables. The Studio, multiple boards, Pinterest import, Monthly Plan, Astrology, Time Capsule and local exports are free today. You must be at least 13 (16 in the EEA where local law requires) to use the service."],
    },
  },
  {
    id: "paid",
    title: { tr: "2. Gelecekteki ücretli özellikler", en: "2. Future paid features" },
    paragraphs: {
      tr: ["Uygulamada gösterilen yıllık veya ömür boyu plan fiyatları yalnızca ön bilgilendirmedir; bugün satış yapılmaz, ödeme alınmaz ve bu fiyatlar bağlayıcı bir teklif değildir. Erken erişim listesine katılmak satın alma anlamına gelmez."],
      en: ["Annual or lifetime plan prices shown in the app are preliminary information only; nothing is sold or charged today and these prices are not a binding offer. Joining the early-access list is not a purchase."],
    },
  },
  {
    id: "cloud",
    title: { tr: "3. Bulut Hesabı önizlemesi", en: "3. Cloud Account preview" },
    paragraphs: {
      tr: ["Bulut Hesabı, henüz duyurulmamış sınırlı bir önizlemedir. Önizleme süresince özellikler değişebilir, kesintiye uğrayabilir veya sonlandırılabilir; bu yüzden cihazındaki panoların ve .mine.json yedeklerin ana kopyan olarak kalmalıdır. Hesabını dilediğin zaman Hesap penceresinden silebilirsin."],
      en: ["The Cloud Account is an unannounced, limited preview. During the preview, features may change, be interrupted or end, so the boards on your device and your .mine.json backups should remain your main copy. You can delete your account from the Account window at any time."],
    },
  },
  {
    id: "content",
    title: { tr: "4. Görseller, Pinterest ve telif hakları", en: "4. Images, Pinterest and copyright" },
    paragraphs: {
      tr: ["Yüklediğin veya bir bağlantıdan eklediğin görsellerin sorumluluğu sana aittir. Pinterest, Pexels veya başka sitelerden eklenen görseller sahiplerine aittir; MINE’a eklemek sana bu görseller üzerinde bir kullanım hakkı vermez. Bu görselleri kişisel ilham için kullan; paylaşmadan, satmadan veya ticari amaçla kullanmadan önce hak sahibinin izinlerini kontrol et.", "MINE bağımsız bir üründür; Pinterest, Pexels, Google, Apple, Meta (Instagram), TikTok veya Spotify ile bağlantılı değildir ve bu şirketler tarafından onaylanmamış ya da desteklenmemiştir. Adı geçen markalar sahiplerine aittir. Telif bildirimleri için minedreamtovision@gmail.com adresine yazabilirsin."],
      en: ["You are responsible for the images you upload or add from a link. Images added from Pinterest, Pexels or other sites belong to their owners; adding them to MINE does not give you any right to use them. Use them for personal inspiration, and check the rights holder’s permissions before sharing, selling or using them commercially.", "MINE is an independent product and is not affiliated with, endorsed or sponsored by Pinterest, Pexels, Google, Apple, Meta (Instagram), TikTok or Spotify. All trademarks belong to their owners. Send copyright notices to minedreamtovision@gmail.com."],
    },
  },
  {
    id: "reflection",
    title: { tr: "5. Astroloji ve öneriler", en: "5. Astrology and suggestions" },
    paragraphs: {
      tr: ["Gezegen konumları astronomik hesaplamalara dayanır; yorumlar, günlük öneriler ve Aylık Plan adımları kişisel düşünme ve planlama içindir. Tıbbi, psikolojik, hukuki, yatırım veya finansal tavsiye değildir ve herhangi bir sonucu garanti etmez."],
      en: ["Planetary positions are based on astronomical calculations; reflections, daily suggestions and Monthly Plan steps are for personal reflection and planning. They are not medical, psychological, legal, investment or financial advice and do not guarantee any outcome."],
    },
  },
  {
    id: "liability",
    title: { tr: "6. Yedekler ve sorumluluk", en: "6. Backups and liability" },
    paragraphs: {
      tr: ["Panoların varsayılan olarak yalnızca cihazında tutulduğu için tarayıcı verilerinin silinmesi, cihaz sıfırlama, tarayıcı politikaları (örneğin Safari’nin site verilerini temizlemesi) veya unutulan kapsül parolaları nedeniyle kaybolan verileri geri getiremeyiz. Düzenli .mine.json yedeği almanı öneririz. MINE “olduğu gibi” sunulur; yürürlükteki hukukun izin verdiği ölçüde dolaylı zararlardan ve veri kaybından sorumlu değiliz."],
      en: ["Because your boards are kept only on your device by default, we cannot recover data lost through cleared browser data, device resets, browser policies (such as Safari clearing site data) or forgotten capsule passcodes. Please keep regular .mine.json backups. MINE is provided “as is”; to the extent permitted by applicable law, we are not liable for indirect damages or data loss."],
    },
  },
  {
    id: "law",
    title: { tr: "7. Uygulanacak hukuk", en: "7. Governing law" },
    paragraphs: {
      tr: ["Bu koşullar Türkiye Cumhuriyeti hukukuna tabidir ve uyuşmazlıklarda İstanbul mahkemeleri yetkilidir. Yaşadığın ülkedeki zorunlu tüketici hakların saklıdır."],
      en: ["These terms are governed by the laws of the Republic of Türkiye and the courts of Istanbul have jurisdiction. Mandatory consumer rights in your country of residence are not affected."],
    },
  },
];
