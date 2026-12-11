import type { TapeColorId } from '../types/board';

export interface TapePaletteEntry {
  id: TapeColorId;
  labelTr: string;
  labelEn: string;
  fill: string;
  border: string;
  swatch: string;
}

export const TAPE_PALETTE: TapePaletteEntry[] = [
  {
    id: 'cream',
    labelTr: 'Krem Bant',
    labelEn: 'Cream Tape',
    fill: 'rgba(238, 229, 210, 0.80)',
    border: 'rgba(182, 168, 142, 0.40)',
    swatch: '#EAE0CC',
  },
  {
    id: 'kraft',
    labelTr: 'Kraft Bant',
    labelEn: 'Kraft Tape',
    fill: 'rgba(205, 173, 134, 0.82)',
    border: 'rgba(148, 114, 76, 0.42)',
    swatch: '#CEAE86',
  },
  {
    id: 'sage',
    labelTr: 'Adaçayı Bant',
    labelEn: 'Sage Tape',
    fill: 'rgba(176, 194, 174, 0.82)',
    border: 'rgba(116, 138, 114, 0.42)',
    swatch: '#B0C2AE',
  },
  {
    id: 'rose',
    labelTr: 'Gül Kurusu Bant',
    labelEn: 'Dusty Rose Tape',
    fill: 'rgba(218, 178, 174, 0.82)',
    border: 'rgba(166, 120, 116, 0.42)',
    swatch: '#DAB2AE',
  },
  {
    id: 'gold',
    labelTr: 'Altın Bant',
    labelEn: 'Warm Gold Tape',
    fill: 'rgba(222, 194, 128, 0.84)',
    border: 'rgba(172, 140, 72, 0.45)',
    swatch: '#DEC280',
  },
  {
    id: 'ink',
    labelTr: 'Siyah Bant',
    labelEn: 'Charcoal Tape',
    fill: 'rgba(34, 33, 30, 0.82)',
    border: 'rgba(80, 76, 70, 0.45)',
    swatch: '#22211E',
  },
];

export function getTapeColors(id?: TapeColorId): TapePaletteEntry {
  return TAPE_PALETTE.find((t) => t.id === id) || TAPE_PALETTE[0];
}

export interface EditorialSticker {
  id: string;
  labelTr: string;
  labelEn: string;
  tags: string;
  aspect: number; // width / height
  svgMarkup: string;
  svgMarkupTr?: string;
}

function makeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const EDITORIAL_STICKERS: EditorialSticker[] = [
  {
    id: 'stk-2027-stamp',
    labelTr: '2027 Posta Mührü',
    labelEn: '2027 Postage Stamp',
    tags: '2027 yıl mühür stamp year',
    aspect: 1.4,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 200"><rect x="10" y="10" width="260" height="180" rx="14" fill="#FAF7F0" stroke="#18181B" stroke-width="4" stroke-dasharray="10 6"/><rect x="24" y="24" width="232" height="152" rx="8" fill="none" stroke="#8C6D46" stroke-width="2"/><text x="140" y="114" text-anchor="middle" font-family="Georgia,serif" font-size="78" fill="#18181B" letter-spacing="2">2027</text><text x="140" y="152" text-anchor="middle" font-family="sans-serif" font-size="17" font-weight="700" fill="#8C6D46" letter-spacing="5">MY YEAR</text></svg>`,
    svgMarkupTr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 200"><rect x="10" y="10" width="260" height="180" rx="14" fill="#FAF7F0" stroke="#18181B" stroke-width="4" stroke-dasharray="10 6"/><rect x="24" y="24" width="232" height="152" rx="8" fill="none" stroke="#8C6D46" stroke-width="2"/><text x="140" y="114" text-anchor="middle" font-family="Georgia,serif" font-size="78" fill="#18181B" letter-spacing="2">2027</text><text x="140" y="152" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#8C6D46" letter-spacing="4">BENİM YILIM</text></svg>`,
  },
  {
    id: 'stk-sparkle-trio',
    labelTr: 'Altın Yıldızlar',
    labelEn: 'Gold Sparkles',
    tags: 'yıldız ışıltı sparkle star gold',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M100 18L114 78L174 92L114 106L100 166L86 106L26 92L86 78Z" fill="#C89F58" stroke="#FAF8F3" stroke-width="5" stroke-linejoin="round"/><path d="M158 26L164 48L186 54L164 60L158 82L152 60L130 54L152 48Z" fill="#18181B"/><path d="M44 134L49 150L65 155L49 160L44 176L39 160L23 155L39 150Z" fill="#8C6D46"/></svg>`,
  },
  {
    id: 'stk-boarding-pass',
    labelTr: 'Uçuş Biletin (2027)',
    labelEn: 'Boarding Pass 2027',
    tags: 'uçak bilet seyahat pasaport flight travel ticket',
    aspect: 1.9,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 200"><rect x="10" y="12" width="360" height="176" rx="18" fill="#FAF8F2" stroke="#18181B" stroke-width="4"/><line x1="252" y1="24" x2="252" y2="176" stroke="#8C6D46" stroke-width="2.5" stroke-dasharray="7 6"/><text x="34" y="54" font-family="sans-serif" font-size="15" font-weight="700" fill="#8C6D46" letter-spacing="3">FIRST CLASS · 2027</text><text x="34" y="114" font-family="Georgia,serif" font-size="48" fill="#18181B">DREAM ✈ REAL</text><text x="34" y="156" font-family="sans-serif" font-size="14" font-weight="600" fill="#5A554E" letter-spacing="2">BOARDING NOW · GATE 01</text><g fill="#18181B"><rect x="276" y="42" width="5" height="116"/><rect x="287" y="42" width="10" height="116"/><rect x="303" y="42" width="4" height="116"/><rect x="313" y="42" width="8" height="116"/><rect x="327" y="42" width="5" height="116"/><rect x="338" y="42" width="11" height="116"/></g></svg>`,
    svgMarkupTr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 200"><rect x="10" y="12" width="360" height="176" rx="18" fill="#FAF8F2" stroke="#18181B" stroke-width="4"/><line x1="252" y1="24" x2="252" y2="176" stroke="#8C6D46" stroke-width="2.5" stroke-dasharray="7 6"/><text x="34" y="54" font-family="sans-serif" font-size="15" font-weight="700" fill="#8C6D46" letter-spacing="3">BİRİNCİ SINIF · 2027</text><text x="34" y="114" font-family="Georgia,serif" font-size="40" fill="#18181B">HAYAL ✈ GERÇEK</text><text x="34" y="156" font-family="sans-serif" font-size="13.5" font-weight="600" fill="#5A554E" letter-spacing="2">BİNİŞ BAŞLADI · KAPI 01</text><g fill="#18181B"><rect x="276" y="42" width="5" height="116"/><rect x="287" y="42" width="10" height="116"/><rect x="303" y="42" width="4" height="116"/><rect x="313" y="42" width="8" height="116"/><rect x="327" y="42" width="5" height="116"/><rect x="338" y="42" width="11" height="116"/></g></svg>`,
  },
  {
    id: 'stk-crescent-moon',
    labelTr: 'Hilal & Yıldız',
    labelEn: 'Crescent Moon & Star',
    tags: 'ay hilal astroloji gökyüzü moon cosmic',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" fill="#181B24" stroke="#E5D8BF" stroke-width="4"/><path d="M116 44A54 54 0 1 0 156 138A42 42 0 1 1 116 44Z" fill="#F2E7CF"/><path d="M138 56L143 72L159 77L143 82L138 98L133 82L117 77L133 72Z" fill="#D4AF6A"/></svg>`,
  },
  {
    id: 'stk-wax-seal',
    labelTr: 'Kırmızı Balmumu Mühür',
    labelEn: 'Crimson Wax Seal',
    tags: 'mühür onay aşk kırmızı wax seal stamp',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M100 14C122 12 146 20 162 36C180 54 188 78 186 104C184 128 176 154 156 170C138 184 114 190 88 186C62 182 38 172 24 150C12 130 12 100 18 76C26 48 44 26 70 18C80 15 90 15 100 14Z" fill="#9E3832"/><circle cx="100" cy="100" r="62" fill="none" stroke="#F6E8E4" stroke-width="3" stroke-opacity="0.72"/><text x="100" y="96" text-anchor="middle" font-family="Georgia,serif" font-size="30" fill="#FAF6F2">MINE</text><text x="100" y="124" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#F2D7D2" letter-spacing="4">2027</text></svg>`,
  },
  {
    id: 'stk-heart-sketch',
    labelTr: 'El Çizimi Kalp',
    labelEn: 'Hand-Drawn Heart',
    tags: 'kalp aşk sevgi heart love',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M100 166C100 166 28 118 28 68C28 42 48 26 70 26C85 26 95 36 100 47C105 36 115 26 130 26C152 26 172 42 172 68C172 118 100 166 100 166Z" fill="#C96B63" stroke="#FAF8F3" stroke-width="8" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'stk-crown-minimal',
    labelTr: 'Minimal Altın Taç',
    labelEn: 'Minimal Gold Crown',
    tags: 'taç başarı liderlik kraliçe kral crown success',
    aspect: 1.3,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 200"><path d="M30 154L18 60L84 104L130 34L176 104L242 60L230 154Z" fill="#D4AF6A" stroke="#18181B" stroke-width="6" stroke-linejoin="round"/><rect x="30" y="158" width="200" height="20" rx="8" fill="#18181B"/></svg>`,
  },
  {
    id: 'stk-compass',
    labelTr: 'Editoryal Pusula',
    labelEn: 'Editorial Compass',
    tags: 'pusula yön seyahat hedef compass direction',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="84" fill="#FAF8F2" stroke="#18181B" stroke-width="4"/><circle cx="100" cy="100" r="68" fill="none" stroke="#8C6D46" stroke-width="1.5" stroke-dasharray="4 4"/><polygon points="100,28 116,100 100,90 84,100" fill="#9E3832"/><polygon points="100,172 116,100 100,110 84,100" fill="#18181B"/><circle cx="100" cy="100" r="8" fill="#FAF8F2" stroke="#18181B" stroke-width="3"/></svg>`,
  },
  {
    id: 'stk-label-yes',
    labelTr: 'EVET! Etiketi',
    labelEn: 'YES! Badge',
    tags: 'evet yes motivasyon enerji sticker',
    aspect: 1.8,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 155"><rect x="10" y="16" width="260" height="122" rx="61" fill="#18181B" stroke="#FAF8F2" stroke-width="8"/><text x="140" y="96" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="64" fill="#FAF8F2" letter-spacing="3">YES!</text></svg>`,
    svgMarkupTr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 155"><rect x="10" y="16" width="260" height="122" rx="61" fill="#18181B" stroke="#FAF8F2" stroke-width="8"/><text x="140" y="96" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="56" fill="#FAF8F2" letter-spacing="3">EVET!</text></svg>`,
  },
  {
    id: 'stk-label-calm',
    labelTr: 'Sakin & Güçlü Etiketi',
    labelEn: 'Calm & Bold Label',
    tags: 'sakin güçlü huzur calm bold minimalist',
    aspect: 2.3,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 148"><rect x="12" y="18" width="316" height="112" rx="14" fill="#FAF7F0" stroke="#18181B" stroke-width="4"/><text x="170" y="88" text-anchor="middle" font-family="Georgia,serif" font-size="42" fill="#18181B">CALM &amp; BOLD</text></svg>`,
    svgMarkupTr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 148"><rect x="12" y="18" width="316" height="112" rx="14" fill="#FAF7F0" stroke="#18181B" stroke-width="4"/><text x="170" y="88" text-anchor="middle" font-family="Georgia,serif" font-size="36" fill="#18181B">SAKİN &amp; GÜÇLÜ</text></svg>`,
  },
  {
    id: 'stk-abundance',
    labelTr: 'Bolluk & Bereket',
    labelEn: 'Abundance Emblem',
    tags: 'para finans bolluk bereket zenginlik money wealth',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="86" fill="#2A3B2E" stroke="#E8DEC8" stroke-width="6"/><circle cx="100" cy="100" r="68" fill="none" stroke="#C8A96B" stroke-width="2"/><text x="100" y="114" text-anchor="middle" font-family="Georgia,serif" font-size="72" fill="#F2E6CC">✦</text><text x="100" y="156" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#D9C59A" letter-spacing="4">ABUNDANCE</text></svg>`,
    svgMarkupTr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="86" fill="#2A3B2E" stroke="#E8DEC8" stroke-width="6"/><circle cx="100" cy="100" r="68" fill="none" stroke="#C8A96B" stroke-width="2"/><text x="100" y="114" text-anchor="middle" font-family="Georgia,serif" font-size="72" fill="#F2E6CC">✦</text><text x="100" y="156" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#D9C59A" letter-spacing="4">BEREKET</text></svg>`,
  },
  {
    id: 'stk-sun-rays',
    labelTr: 'Sıcak Güneş',
    labelEn: 'Warm Sun',
    tags: 'güneş enerji sabah yaz sun morning',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="42" fill="#DDA15E"/><g stroke="#DDA15E" stroke-width="8" stroke-linecap="round"><line x1="100" y1="18" x2="100" y2="42"/><line x1="100" y1="158" x2="100" y2="182"/><line x1="18" y1="100" x2="42" y2="100"/><line x1="158" y1="100" x2="182" y2="100"/><line x1="42" y1="42" x2="59" y2="59"/><line x1="141" y1="141" x2="158" y2="158"/><line x1="158" y1="42" x2="141" y2="59"/><line x1="59" y1="141" x2="42" y2="158"/></g></svg>`,
  },
  {
    id: 'stk-coffee-cup',
    labelTr: 'Sabah Kahvesi',
    labelEn: 'Morning Espresso',
    tags: 'kahve kafe sabah ritüel coffee espresso',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect x="44" y="76" width="96" height="82" rx="18" fill="#FAF7F0" stroke="#18181B" stroke-width="6"/><path d="M140 92H158C170 92 178 100 178 112C178 124 170 132 158 132H140" fill="none" stroke="#18181B" stroke-width="6"/><path d="M74 56C74 44 82 44 82 32M106 56C106 44 114 44 114 32" fill="none" stroke="#8C6D46" stroke-width="5" stroke-linecap="round"/><line x1="34" y1="168" x2="156" y2="168" stroke="#18181B" stroke-width="6" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'stk-arrow-curved',
    labelTr: 'El Çizimi Ok',
    labelEn: 'Hand-Drawn Arrow',
    tags: 'ok işaret vurgu arrow highlight',
    aspect: 1.8,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 155"><path d="M26 116C74 44 164 38 238 82" fill="none" stroke="#18181B" stroke-width="8" stroke-linecap="round"/><path d="M210 52L244 84L202 102" fill="none" stroke="#18181B" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'stk-botanical-leaf',
    labelTr: 'Zeytin Dalı',
    labelEn: 'Botanical Branch',
    tags: 'yaprak doğa huzur sağlık botanical leaf wellness',
    aspect: 0.9,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 200"><path d="M90 184C88 128 94 74 108 24" fill="none" stroke="#4D664D" stroke-width="5" stroke-linecap="round"/><ellipse cx="64" cy="126" rx="26" ry="13" transform="rotate(-32 64 126)" fill="#7A9679"/><ellipse cx="122" cy="112" rx="26" ry="13" transform="rotate(28 122 112)" fill="#5E7A5D"/><ellipse cx="68" cy="76" rx="24" ry="12" transform="rotate(-26 68 76)" fill="#5E7A5D"/><ellipse cx="124" cy="64" rx="22" ry="11" transform="rotate(24 124 64)" fill="#7A9679"/><ellipse cx="106" cy="28" rx="14" ry="22" transform="rotate(14 106 28)" fill="#4D664D"/></svg>`,
  },
  {
    id: 'stk-manifest-badge',
    labelTr: 'Daire Mühür ("HAYAL")',
    labelEn: 'Circular Dream Stamp',
    tags: 'hayal dream to vision mühür daire',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220"><circle cx="110" cy="110" r="96" fill="#FAF8F3" stroke="#18181B" stroke-width="4"/><circle cx="110" cy="110" r="80" fill="none" stroke="#8C6D46" stroke-width="2" stroke-dasharray="5 5"/><text x="110" y="96" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#18181B">DREAM</text><text x="110" y="124" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#8C6D46" letter-spacing="4">TO VISION</text><text x="110" y="154" text-anchor="middle" font-family="Georgia,serif" font-size="22" fill="#18181B">✦ 2027 ✦</text></svg>`,
    svgMarkupTr: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220"><circle cx="110" cy="110" r="96" fill="#FAF8F3" stroke="#18181B" stroke-width="4"/><circle cx="110" cy="110" r="80" fill="none" stroke="#8C6D46" stroke-width="2" stroke-dasharray="5 5"/><text x="110" y="96" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#18181B">HAYAL</text><text x="110" y="124" text-anchor="middle" font-family="sans-serif" font-size="12.5" font-weight="700" fill="#8C6D46" letter-spacing="3.5">VİZYONA</text><text x="110" y="154" text-anchor="middle" font-family="Georgia,serif" font-size="22" fill="#18181B">✦ 2027 ✦</text></svg>`,
  },
  {
    id: 'stk-ribbon-bow',
    labelTr: 'Zarif Kurdele',
    labelEn: 'Editorial Ribbon Bow',
    tags: 'kurdele estetik moda şık ribbon bow aesthetic',
    aspect: 1.4,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 185"><path d="M130 82C96 34 32 34 32 76C32 106 86 102 130 82Z" fill="#D7B2AC" stroke="#18181B" stroke-width="5"/><path d="M130 82C164 34 228 34 228 76C228 106 174 102 130 82Z" fill="#D7B2AC" stroke="#18181B" stroke-width="5"/><path d="M124 88L78 166M136 88L182 166" stroke="#18181B" stroke-width="10" stroke-linecap="round"/><circle cx="130" cy="82" r="14" fill="#FAF7F0" stroke="#18181B" stroke-width="5"/></svg>`,
  },
  {
    id: 'stk-checkmark-seal',
    labelTr: 'Gerçekleşti Onayı',
    labelEn: 'Claimed Checkmark',
    tags: 'onay başardım gerçekleşti check done claimed',
    aspect: 1,
    svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><circle cx="100" cy="100" r="84" fill="#4B6B50" stroke="#FAF8F3" stroke-width="8"/><path d="M62 102L88 128L142 74" fill="none" stroke="#FAF8F3" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
];

export function getStickerDataUrl(sticker: EditorialSticker, lang: 'tr' | 'en' = 'en'): string {
  const markup = lang === 'tr' && sticker.svgMarkupTr ? sticker.svgMarkupTr : sticker.svgMarkup;
  return makeSvgDataUrl(markup);
}
