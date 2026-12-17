export const labels = {
  sea: ['Dalgalar', 'Waves'],
  rain: ['Yağmur', 'Rain'],
  thunder: ['Uzak gök gürültüsü', 'Distant thunder'],
  fire: ['Şömine', 'Fireplace'],
  forest: ['Orman esintisi', 'Forest breeze'],
  birds: ['Kuşlar', 'Birds'],
  stream: ['Dere', 'Stream'],
  night: ['Yaz gecesi', 'Summer night'],
  piano: ['Yumuşak piyano', 'Soft piano'],
  ambient: ['Ortam tonu', 'Ambient'],
  cafe: ['Kafe', 'Café'],
  brown: ['Kahverengi gürültü', 'Brown noise'],
} as const;
export type Sound = keyof typeof labels;
export const sounds = Object.keys(labels) as Sound[];
export type Layers = Partial<Record<Sound, number>>;
export type Mix = { layers: Layers; volume: number; muted: boolean };
export type Favorite = { name: string; layers: Layers };
export const maxLayers = 4;
export const presets: { title: [string, string]; layers: Layers }[] = [
  { title: ['Yağmurlu Bir Akşam', 'Rainy Evening'], layers: { rain: 65, fire: 44, piano: 34 } },
  { title: ['Ege Sabahı', 'Aegean Morning'], layers: { sea: 70, birds: 36, forest: 24 } },
  { title: ['Ormanın İçinde', 'Deep in the Woods'], layers: { stream: 57, forest: 48, birds: 35 } },
  { title: ['Gece Yarısı', 'Midnight'], layers: { night: 53, ambient: 49 } },
  { title: ['Derin Odak', 'Deep Focus'], layers: { brown: 68, rain: 36 } },
  { title: ['Pazar Sabahı', 'Sunday Morning'], layers: { cafe: 47, piano: 61 } },
];
export function cleanLayers(input: Layers | null | undefined) {
  const result: Layers = {};
  for (const key of sounds) {
    const n = input?.[key];
    if (typeof n === 'number' && Number.isFinite(n))
      result[key] = Math.round(Math.max(0, Math.min(100, n)));
    if (Object.keys(result).length === maxLayers) break;
  }
  return result;
}
export function toggleLayer(layers: Layers, key: Sound) {
  const next = { ...layers };
  if (key in next) delete next[key];
  else if (Object.keys(next).length < maxLayers) next[key] = 55;
  return next;
}
export function readSettings(raw: string | null): { mix: Mix; favorites: Favorite[] } {
  try {
    const data = JSON.parse(raw || '{}');
    const favorites: Favorite[] = [];
    if (Array.isArray(data.favorites))
      for (const entry of data.favorites) {
        const name = typeof entry?.name === 'string' ? entry.name.trim().slice(0, 36) : '';
        const layers = cleanLayers(entry?.layers);
        if (name && Object.keys(layers).length && !favorites.some((f) => f.name === name))
          favorites.push({ name, layers });
      }
    const vol = data.mix?.volume;
    return {
      mix: {
        layers: cleanLayers(data.mix?.layers),
        muted: data.mix?.muted === true,
        volume: Number.isFinite(vol) ? Math.max(0, Math.min(100, vol)) : 60,
      },
      favorites,
    };
  } catch {
    return { mix: { layers: {}, volume: 60, muted: false }, favorites: [] };
  }
}
export const settingsKey = 'mine_atmosphere_v1';
export function loadMix() {
  try {
    return readSettings(localStorage.getItem(settingsKey));
  } catch {
    return readSettings(null);
  }
}
