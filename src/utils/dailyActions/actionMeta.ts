// Generated once from MINE_Focus_Actions.tsv — static typed data, no runtime TSV fetch.
export type FocusTag =
  | 'plan'
  | 'simplify'
  | 'practice'
  | 'explore'
  | 'rest'
  | 'review'
  | 'write'
  | 'research'
  | 'communicate'
  | 'create'
  | 'imagine'
  | 'connect';

export type ActionMeta = {
  tags: readonly FocusTag[];
  micro_tr: string;
  micro_en: string;
  custom_tr: string | null;
  custom_en: string | null;
};

export const ACTION_META: Record<string, ActionMeta> = {
  "focus.A": {
    "tags": [
      "plan",
      "simplify"
    ],
    "micro_tr": "Gereksiz bir sekmeyi kapat.",
    "micro_en": "Close one distracting tab.",
    "custom_tr": null,
    "custom_en": null
  },
  "focus.B": {
    "tags": [
      "practice"
    ],
    "micro_tr": "Tek bir iş seç ve ilk satırına başla.",
    "micro_en": "Pick one task and start on the first line.",
    "custom_tr": "Bildirimleri kapat. Tek bir iş seç ve süre boyunca ona odaklan.",
    "custom_en": "Silence notifications. Choose one task and stay with it until the timer ends."
  },
  "focus.C": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Yarın çalışmaya başlayacağın saati seç.",
    "micro_en": "Pick a time to start work tomorrow.",
    "custom_tr": null,
    "custom_en": null
  },
  "reading.A": {
    "tags": [
      "explore"
    ],
    "micro_tr": "Okumak istediğin bir kitabın adını yaz.",
    "micro_en": "Write down one book you’d like to read.",
    "custom_tr": null,
    "custom_en": null
  },
  "reading.B": {
    "tags": [
      "practice"
    ],
    "micro_tr": "Kitabını aç ve ilk cümleyi oku.",
    "micro_en": "Open your book and read the first sentence.",
    "custom_tr": "Kitabını aç. Son birkaç dakikayı aklında kalanları yazmaya ayır.",
    "custom_en": "Open your book. Save the last few minutes to write what stayed with you."
  },
  "reading.C": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Kitabını görebileceğin bir yere bırak.",
    "micro_en": "Leave your book somewhere you’ll see it.",
    "custom_tr": null,
    "custom_en": null
  },
  "movement.A": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Bir sonraki hareket molan için bir saat seç.",
    "micro_en": "Pick a time for your next movement break.",
    "custom_tr": null,
    "custom_en": null
  },
  "movement.B": {
    "tags": [
      "practice",
      "rest"
    ],
    "micro_tr": "Sana iyi gelen bir hareketi bir kez yap.",
    "micro_en": "Try one familiar movement that feels good.",
    "custom_tr": null,
    "custom_en": null
  },
  "movement.C": {
    "tags": [
      "review"
    ],
    "micro_tr": "Hareket etmeye neyin engel olduğunu tek kelimeyle yaz.",
    "micro_en": "Name one thing that gets in the way of moving.",
    "custom_tr": null,
    "custom_en": null
  },
  "calm.A": {
    "tags": [
      "rest"
    ],
    "micro_tr": "Telefonunu sessize al ve çevrendeki bir sesi dinle.",
    "micro_en": "Silence your phone and listen for one sound around you.",
    "custom_tr": "Rahat bir yere yerleş. Hazır olduğunda çevrendeki seslere kulak ver.",
    "custom_en": "Settle somewhere comfortable. When you’re ready, listen to the sounds around you."
  },
  "calm.B": {
    "tags": [
      "simplify",
      "write"
    ],
    "micro_tr": "Aklını meşgul eden bir şeyi tek kelimeyle yaz.",
    "micro_en": "Write one word for something on your mind.",
    "custom_tr": null,
    "custom_en": null
  },
  "calm.C": {
    "tags": [
      "rest"
    ],
    "micro_tr": "Bir an gözlerini ekrandan ayır ve uzak bir noktaya bak.",
    "micro_en": "Look away from the screen and rest your gaze on a distant point.",
    "custom_tr": "Kendin için yapmak istediğin bir şey seç. Bu zamanı ona ayır.",
    "custom_en": "Choose one thing you’d like to do for yourself. Use this time for it."
  },
  "run.A": {
    "tags": [
      "explore",
      "plan"
    ],
    "micro_tr": "Koşuna nereden başlayacağını seç.",
    "micro_en": "Choose a starting point for your run.",
    "custom_tr": null,
    "custom_en": null
  },
  "run.B": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Bir sonraki koşuna uygun bir gün seç.",
    "micro_en": "Pick a day for your next run.",
    "custom_tr": null,
    "custom_en": null
  },
  "run.C": {
    "tags": [
      "review"
    ],
    "micro_tr": "Koşuda önce neyi takip edeceğine karar ver. Süre mi, mesafe mi?",
    "micro_en": "Pick one thing to track on your run. Time or distance?",
    "custom_tr": null,
    "custom_en": null
  },
  "strength.A": {
    "tags": [
      "research"
    ],
    "micro_tr": "Hareketin en zor görünen kısmını adlandır.",
    "micro_en": "Name the part of the move that looks hardest.",
    "custom_tr": null,
    "custom_en": null
  },
  "strength.B": {
    "tags": [
      "plan",
      "review"
    ],
    "micro_tr": "Bir sonraki denemende izleyeceğin tek ayrıntıyı seç.",
    "micro_en": "Pick one detail to watch on your next attempt.",
    "custom_tr": null,
    "custom_en": null
  },
  "strength.C": {
    "tags": [
      "communicate"
    ],
    "micro_tr": "Hareketle ilgili tek bir soru yaz.",
    "micro_en": "Write one question about the movement.",
    "custom_tr": null,
    "custom_en": null
  },
  "travel.A": {
    "tags": [
      "explore",
      "plan"
    ],
    "micro_tr": "Gitmek istediğin bir yerin adını yaz.",
    "micro_en": "Name one place you’d like to visit.",
    "custom_tr": null,
    "custom_en": null
  },
  "travel.B": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Seyahat için bir ay seç.",
    "micro_en": "Pick a month for your trip.",
    "custom_tr": null,
    "custom_en": null
  },
  "travel.C": {
    "tags": [
      "research"
    ],
    "micro_tr": "Aklına gelen ilk seyahat masrafını yaz.",
    "micro_en": "Jot down the first travel cost that comes to mind.",
    "custom_tr": null,
    "custom_en": null
  },
  "relocate.A": {
    "tags": [
      "explore"
    ],
    "micro_tr": "Yaşamak istediğin çevreyi tek kelimeyle anlat.",
    "micro_en": "Describe your ideal neighborhood in one word.",
    "custom_tr": null,
    "custom_en": null
  },
  "relocate.B": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Taşınırken bütçeye ekleyeceğin bir masrafı yaz.",
    "micro_en": "List one moving expense to budget for.",
    "custom_tr": null,
    "custom_en": null
  },
  "relocate.C": {
    "tags": [
      "simplify"
    ],
    "micro_tr": "Yeni evinde mutlaka olmasını istediğin bir şeyi seç.",
    "micro_en": "Pick one must-have for your next home.",
    "custom_tr": null,
    "custom_en": null
  },
  "decor.A": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Değiştirmek istediğin bir köşe seç.",
    "micro_en": "Pick a corner you’d like to change.",
    "custom_tr": null,
    "custom_en": null
  },
  "decor.B": {
    "tags": [
      "practice",
      "simplify"
    ],
    "micro_tr": "Bir eşyayı yerine koy.",
    "micro_en": "Put one item back in its place.",
    "custom_tr": null,
    "custom_en": null
  },
  "decor.C": {
    "tags": [
      "create",
      "imagine"
    ],
    "micro_tr": "Odanda görmek istediğin bir renk seç.",
    "micro_en": "Choose a color you’d like in your room.",
    "custom_tr": null,
    "custom_en": null
  },
  "pet.A": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Günlük bakıma ne zaman vakit ayırabileceğini düşün.",
    "micro_en": "Find a moment in your day for pet care.",
    "custom_tr": null,
    "custom_en": null
  },
  "pet.B": {
    "tags": [
      "research",
      "plan"
    ],
    "micro_tr": "Düzenli bakım masraflarından birini yaz.",
    "micro_en": "Note one recurring pet care cost.",
    "custom_tr": null,
    "custom_en": null
  },
  "pet.C": {
    "tags": [
      "research",
      "communicate"
    ],
    "micro_tr": "Sahiplenmeden önce sormak istediğin bir soruyu yaz.",
    "micro_en": "Write one question you’d ask before adopting.",
    "custom_tr": null,
    "custom_en": null
  },
  "buy.A": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Üründe aradığın ilk özelliği yaz.",
    "micro_en": "Name the first feature you’d look for.",
    "custom_tr": null,
    "custom_en": null
  },
  "buy.B": {
    "tags": [
      "research",
      "review"
    ],
    "micro_tr": "İki ürünü karşılaştırırken ilk bakacağın özelliği seç.",
    "micro_en": "Pick one feature to compare first.",
    "custom_tr": null,
    "custom_en": null
  },
  "buy.C": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Fiyat dışında hesaba katacağın bir gideri yaz.",
    "micro_en": "Note one cost beyond the listed price.",
    "custom_tr": null,
    "custom_en": null
  },
  "car.A": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Aracı en çok ne için kullanacağını yaz.",
    "micro_en": "Name the main reason you’d use the car.",
    "custom_tr": null,
    "custom_en": null
  },
  "car.B": {
    "tags": [
      "research"
    ],
    "micro_tr": "İlanlarda karşılaştıracağın ilk bilgiyi seç.",
    "micro_en": "Pick the first detail to compare across listings.",
    "custom_tr": null,
    "custom_en": null
  },
  "car.C": {
    "tags": [
      "review"
    ],
    "micro_tr": "Aracın düzenli bir giderini yaz.",
    "micro_en": "List one recurring car expense.",
    "custom_tr": null,
    "custom_en": null
  },
  "property.A": {
    "tags": [
      "explore"
    ],
    "micro_tr": "Ev aramak istediğin bir semt seç.",
    "micro_en": "Choose one area to look for a home.",
    "custom_tr": null,
    "custom_en": null
  },
  "property.B": {
    "tags": [
      "review",
      "simplify"
    ],
    "micro_tr": "Bir ilandan hemen vazgeçmene neden olacak bir özellik yaz.",
    "micro_en": "Name one deal breaker in a listing.",
    "custom_tr": null,
    "custom_en": null
  },
  "property.C": {
    "tags": [
      "communicate"
    ],
    "micro_tr": "Evi gezerken soracağın ilk soruyu yaz.",
    "micro_en": "Write the first question you’d ask at a viewing.",
    "custom_tr": null,
    "custom_en": null
  },
  "savings.A": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Birikimine kısa bir isim ver.",
    "micro_en": "Give your savings goal a short name.",
    "custom_tr": null,
    "custom_en": null
  },
  "savings.B": {
    "tags": [
      "review"
    ],
    "micro_tr": "Bugün yaptığın bir harcamayı hatırla.",
    "micro_en": "Recall one recent expense.",
    "custom_tr": null,
    "custom_en": null
  },
  "savings.C": {
    "tags": [
      "plan",
      "review"
    ],
    "micro_tr": "Birikimine tekrar bakacağın günü seç.",
    "micro_en": "Pick a day to check your savings.",
    "custom_tr": null,
    "custom_en": null
  },
  "startup.A": {
    "tags": [
      "research"
    ],
    "micro_tr": "Fikrinden yararlanabilecek birini düşün.",
    "micro_en": "Think of one person who could use your idea.",
    "custom_tr": null,
    "custom_en": null
  },
  "startup.B": {
    "tags": [
      "create"
    ],
    "micro_tr": "Fikrinin çözdüğü bir sorunu yaz.",
    "micro_en": "Name one problem your idea solves.",
    "custom_tr": null,
    "custom_en": null
  },
  "startup.C": {
    "tags": [
      "communicate"
    ],
    "micro_tr": "Olası bir müşteriye soracağın ilk soruyu yaz.",
    "micro_en": "Draft your first question for a potential customer.",
    "custom_tr": null,
    "custom_en": null
  },
  "music.A": {
    "tags": [
      "write",
      "imagine"
    ],
    "micro_tr": "Şarkının ilk dizesi için bir kelime seç.",
    "micro_en": "Pick a word for your opening lyric.",
    "custom_tr": null,
    "custom_en": null
  },
  "music.B": {
    "tags": [
      "practice",
      "create"
    ],
    "micro_tr": "Aklına gelen kısa bir melodiyi mırıldan.",
    "micro_en": "Hum a short melody that comes to mind.",
    "custom_tr": null,
    "custom_en": null
  },
  "music.C": {
    "tags": [
      "review",
      "research"
    ],
    "micro_tr": "Bir şarkının girişini dinle. İlk hangi ses geliyor?",
    "micro_en": "Listen to the opening of a song. Which sound comes first?",
    "custom_tr": null,
    "custom_en": null
  },
  "content.A": {
    "tags": [
      "imagine"
    ],
    "micro_tr": "İzleyicinin sorabileceği bir soruyu yaz.",
    "micro_en": "Write one question your audience might ask.",
    "custom_tr": null,
    "custom_en": null
  },
  "content.B": {
    "tags": [
      "write",
      "communicate"
    ],
    "micro_tr": "Paylaşımının ilk cümlesini sesli dene.",
    "micro_en": "Try saying the first line of your post aloud.",
    "custom_tr": null,
    "custom_en": null
  },
  "content.C": {
    "tags": [
      "create"
    ],
    "micro_tr": "İlk karede ne göstereceğini seç.",
    "micro_en": "Choose what to show in the opening frame.",
    "custom_tr": null,
    "custom_en": null
  },
  "career.A": {
    "tags": [
      "review"
    ],
    "micro_tr": "Yeni işinde aradığın tek bir özelliği yaz.",
    "micro_en": "Name one thing you want in your next job.",
    "custom_tr": null,
    "custom_en": null
  },
  "career.B": {
    "tags": [
      "write"
    ],
    "micro_tr": "Gurur duyduğun bir işi tek cümleyle anlat.",
    "micro_en": "Describe a piece of work you’re proud of in one sentence.",
    "custom_tr": null,
    "custom_en": null
  },
  "career.C": {
    "tags": [
      "communicate",
      "practice"
    ],
    "micro_tr": "Bir görüşmede kendini tek cümleyle tanıtmayı dene.",
    "micro_en": "Practice a one-sentence introduction for an interview.",
    "custom_tr": null,
    "custom_en": null
  },
  "language.A": {
    "tags": [
      "research",
      "practice"
    ],
    "micro_tr": "Yakınındaki bir nesnenin adını öğrendiğin dilde söyle.",
    "micro_en": "Name a nearby object in the language you’re learning.",
    "custom_tr": null,
    "custom_en": null
  },
  "language.B": {
    "tags": [
      "practice"
    ],
    "micro_tr": "Öğrendiğin dilde kısa bir cümle dinle.",
    "micro_en": "Listen to a short sentence in the language you’re learning.",
    "custom_tr": null,
    "custom_en": null
  },
  "language.C": {
    "tags": [
      "communicate",
      "practice"
    ],
    "micro_tr": "Öğrendiğin dilde kendini tek cümleyle tanıt.",
    "micro_en": "Introduce yourself in one sentence in the language you’re learning.",
    "custom_tr": null,
    "custom_en": null
  },
  "instrument.A": {
    "tags": [
      "explore"
    ],
    "micro_tr": "Çalmak istediğin bir parçanın adını yaz.",
    "micro_en": "Name a piece you’d like to play.",
    "custom_tr": null,
    "custom_en": null
  },
  "instrument.B": {
    "tags": [
      "practice"
    ],
    "micro_tr": "Sevdiğin bir parçanın ritmini elinle tut.",
    "micro_en": "Tap the beat of a song you like.",
    "custom_tr": null,
    "custom_en": null
  },
  "instrument.C": {
    "tags": [
      "review",
      "practice"
    ],
    "micro_tr": "Bir melodinin ilk birkaç notasını mırıldan.",
    "micro_en": "Hum the first few notes of a melody.",
    "custom_tr": null,
    "custom_en": null
  },
  "study.A": {
    "tags": [
      "research"
    ],
    "micro_tr": "Bugün yanıtını öğrenmek istediğin soruyu yaz.",
    "micro_en": "Write a question you want answered today.",
    "custom_tr": null,
    "custom_en": null
  },
  "study.B": {
    "tags": [
      "practice"
    ],
    "micro_tr": "Bir örneğin ilk adımını dene.",
    "micro_en": "Try the first step of an example.",
    "custom_tr": null,
    "custom_en": null
  },
  "study.C": {
    "tags": [
      "review"
    ],
    "micro_tr": "Konuyla ilgili hatırladığın bir bilgiyi sesli söyle.",
    "micro_en": "Say one thing you remember about the topic.",
    "custom_tr": null,
    "custom_en": null
  },
  "photo.A": {
    "tags": [
      "create",
      "practice"
    ],
    "micro_tr": "Yakınındaki bir nesneyi farklı bir açıdan çek.",
    "micro_en": "Photograph an object nearby from a new angle.",
    "custom_tr": null,
    "custom_en": null
  },
  "photo.B": {
    "tags": [
      "explore",
      "create"
    ],
    "micro_tr": "Kareye almak istediğin bir gölge bul.",
    "micro_en": "Find a shadow you’d like to photograph.",
    "custom_tr": null,
    "custom_en": null
  },
  "photo.C": {
    "tags": [
      "review"
    ],
    "micro_tr": "Sevdiğin bir fotoğrafta ilk gördüğün ayrıntıyı bul.",
    "micro_en": "Notice the first detail you see in a favorite photo.",
    "custom_tr": null,
    "custom_en": null
  },
  "writing.A": {
    "tags": [
      "write"
    ],
    "micro_tr": "Bir sahnenin ilk satırını yaz.",
    "micro_en": "Write the opening line of a scene.",
    "custom_tr": null,
    "custom_en": null
  },
  "writing.B": {
    "tags": [
      "write",
      "practice"
    ],
    "micro_tr": "Aklına gelen ilk cümleyi düzeltmeden yaz.",
    "micro_en": "Write the first sentence that comes to mind without editing it.",
    "custom_tr": "Bir konu seç. Süre boyunca yazdıklarını düzeltmeden devam et.",
    "custom_en": "Pick a topic. Keep writing without editing until the timer ends."
  },
  "writing.C": {
    "tags": [
      "imagine"
    ],
    "micro_tr": "Karakterinin bugün ne istediğini seç.",
    "micro_en": "Decide what your character wants today.",
    "custom_tr": null,
    "custom_en": null
  },
  "partner.A": {
    "tags": [
      "connect",
      "plan"
    ],
    "micro_tr": "Birlikte yapmak istediğin bir şeyi düşün.",
    "micro_en": "Think of one thing you’d like to do together.",
    "custom_tr": null,
    "custom_en": null
  },
  "partner.B": {
    "tags": [
      "connect",
      "write"
    ],
    "micro_tr": "Partnerine teşekkür etmek istediğin bir anı hatırla.",
    "micro_en": "Recall a moment you’d like to thank your partner for.",
    "custom_tr": null,
    "custom_en": null
  },
  "partner.C": {
    "tags": [
      "connect",
      "communicate"
    ],
    "micro_tr": "Bir sonraki sohbetiniz için bir soru düşün.",
    "micro_en": "Think of a question for your next conversation.",
    "custom_tr": null,
    "custom_en": null
  },
  "family.A": {
    "tags": [
      "communicate",
      "connect"
    ],
    "micro_tr": "Ailenden birine yazmak istediğin ilk cümleyi düşün.",
    "micro_en": "Think of a first line for a note to a family member.",
    "custom_tr": null,
    "custom_en": null
  },
  "family.B": {
    "tags": [
      "connect",
      "review"
    ],
    "micro_tr": "Ailenle ilgili sevdiğin bir anıyı hatırla.",
    "micro_en": "Recall a favorite family memory.",
    "custom_tr": null,
    "custom_en": null
  },
  "family.C": {
    "tags": [
      "plan",
      "connect"
    ],
    "micro_tr": "Birlikte yapabileceğiniz bir şey seç.",
    "micro_en": "Pick something you could do together.",
    "custom_tr": null,
    "custom_en": null
  },
  "friends.A": {
    "tags": [
      "connect",
      "communicate"
    ],
    "micro_tr": "Görüşmek istediğin bir arkadaşının adını yaz.",
    "micro_en": "Name a friend you’d like to catch up with.",
    "custom_tr": null,
    "custom_en": null
  },
  "friends.B": {
    "tags": [
      "explore",
      "plan"
    ],
    "micro_tr": "Buluşmak için bir yer düşün.",
    "micro_en": "Think of a place to meet.",
    "custom_tr": null,
    "custom_en": null
  },
  "friends.C": {
    "tags": [
      "connect"
    ],
    "micro_tr": "Bir arkadaşını hatırlatan bir şarkı seç.",
    "micro_en": "Pick a song that reminds you of a friend.",
    "custom_tr": null,
    "custom_en": null
  },
  "social.A": {
    "tags": [
      "explore",
      "connect"
    ],
    "micro_tr": "Bir grupta denemek istediğin bir hobi seç.",
    "micro_en": "Choose a hobby you’d like to try with a group.",
    "custom_tr": null,
    "custom_en": null
  },
  "social.B": {
    "tags": [
      "research",
      "explore"
    ],
    "micro_tr": "Katılmak istediğin bir etkinlik türü seç.",
    "micro_en": "Pick a type of event you’d like to attend.",
    "custom_tr": null,
    "custom_en": null
  },
  "social.C": {
    "tags": [
      "communicate"
    ],
    "micro_tr": "Yeni tanıştığın birine sorabileceğin bir soru düşün.",
    "micro_en": "Think of one question for someone you’ve just met.",
    "custom_tr": null,
    "custom_en": null
  },
  "shared.A": {
    "tags": [
      "connect",
      "plan"
    ],
    "micro_tr": "Birlikte kutlamak istediğin ilk başarıyı adlandır.",
    "micro_en": "Name the first milestone you’d like to celebrate together.",
    "custom_tr": null,
    "custom_en": null
  },
  "shared.B": {
    "tags": [
      "plan"
    ],
    "micro_tr": "Ortak işte bugün üstlenebileceğin tek bir şey seç.",
    "micro_en": "Pick one part of your shared project you could take on today.",
    "custom_tr": null,
    "custom_en": null
  },
  "shared.C": {
    "tags": [
      "create"
    ],
    "micro_tr": "Ortak fikrinizi tek cümleyle anlatmayı dene.",
    "micro_en": "Try describing your shared idea in one sentence.",
    "custom_tr": null,
    "custom_en": null
  },
  "project.A": {
    "tags": [
      "create",
      "practice"
    ],
    "micro_tr": "İlk taslağına bir başlık ver.",
    "micro_en": "Give your first draft a title.",
    "custom_tr": null,
    "custom_en": null
  },
  "project.B": {
    "tags": [
      "simplify",
      "plan"
    ],
    "micro_tr": "İlk sürümden çıkarabileceğin bir ayrıntıyı yaz.",
    "micro_en": "Note one detail you could leave out of the first version.",
    "custom_tr": null,
    "custom_en": null
  },
  "project.C": {
    "tags": [
      "communicate"
    ],
    "micro_tr": "Fikrinle ilgili hangi noktada görüş almak istediğini seç.",
    "micro_en": "Pick one part of your idea you’d like feedback on.",
    "custom_tr": null,
    "custom_en": null
  },
  "explore.A": {
    "tags": [
      "review"
    ],
    "micro_tr": "Bu görselde seni çeken bir ayrıntıyı seç.",
    "micro_en": "Pick one detail in this image that draws you in.",
    "custom_tr": null,
    "custom_en": null
  },
  "explore.B": {
    "tags": [
      "imagine"
    ],
    "micro_tr": "Hayalindeki bir sabahı tek kelimeyle anlat.",
    "micro_en": "Describe a morning in your dream life in one word.",
    "custom_tr": null,
    "custom_en": null
  },
  "explore.C": {
    "tags": [
      "imagine",
      "rest"
    ],
    "micro_tr": "Bu hayali sana hatırlatan bir ses düşün.",
    "micro_en": "Think of a sound that reminds you of this dream.",
    "custom_tr": null,
    "custom_en": null
  }
};
