import { useState, useRef, useEffect } from 'react';
import {
  AudioLines,
  Bird,
  Check,
  CloudLightning,
  CloudRain,
  Coffee,
  Flame,
  Heart,
  Leaf,
  Moon,
  Music2,
  Piano,
  Trash2,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  labels,
  sounds,
  maxLayers,
  toggleLayer,
  presets,
  type Favorite,
  type Mix,
  type Sound,
  type Layers,
} from '../utils/atmospheres';

const icons = {
  sea: Waves,
  rain: CloudRain,
  thunder: CloudLightning,
  fire: Flame,
  forest: Wind,
  birds: Bird,
  stream: Leaf,
  night: Moon,
  piano: Piano,
  ambient: Music2,
  cafe: Coffee,
  brown: AudioLines,
};
type Props = {
  tr: boolean;
  mix: Mix;
  change: (m: Mix) => void;
  dismiss: () => void;
  favorites: Favorite[];
  save: (f: Favorite[]) => void;
  error: string;
  paused: boolean;
};
export default function AtmosphereMixer({
  tr,
  mix,
  change,
  dismiss,
  favorites,
  save,
  error,
  paused,
}: Props) {
  const [tab, choose] = useState(0);
  const [name, setName] = useState('');
  const [showCredits, setShowCredits] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const l = tr ? 0 : 1;
  const active = Object.keys(mix.layers).length;
  const available = active < maxLayers;
  const naming = name.trim();
  const same = (layers: Layers) => sounds.every((k) => layers[k] === mix.layers[k]);
  const describe = (layers: Layers) =>
    sounds
      .filter((k) => k in layers)
      .map((k) => labels[k][l])
      .join(' · ');
  const apply = (layers: Layers) => change({ ...mix, layers, muted: false });
  useEffect(() => {
    const el = sheet.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={sheet}
      className="mix-panel"
      aria-labelledby="mix-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (showCredits) setShowCredits(false);
        else dismiss();
      }}
      onClick={(e) => {
        if (e.target === sheet.current) {
          if (showCredits) setShowCredits(false);
          else dismiss();
        }
      }}
    >
      <div className="mix-inner">
        <header>
          <h3 id="mix-heading">
            {showCredits
              ? tr
                ? 'Ses kaynakları'
                : 'Sound credits'
              : tr
                ? 'Atmosferini seç'
                : 'Choose your atmosphere'}
          </h3>
          <button
            type="button"
            onClick={() => (showCredits ? setShowCredits(false) : dismiss())}
            aria-label={
              showCredits
                ? tr
                  ? 'Ses kaynaklarını kapat'
                  : 'Close sound credits'
                : tr
                  ? 'Kapat'
                  : 'Close'
            }
          >
            <X size={19} />
          </button>
        </header>
        {showCredits ? (
          <div className="mix-credits-panel" id="sound-credits-panel" role="region" aria-label={tr ? 'Ses kaynakları' : 'Sound credits'}>
            <div className="mix-scroll mix-credits-scroll">
              <p className="mix-credits-lead">
                {tr
                  ? 'Alan kayıtları Blanket üzerinden derlenmiş, kırpılmış, dengelenmiş ve MP3 olarak hazırlanmıştır.'
                  : 'Field recordings via Blanket, trimmed, downmixed, levelled, crossfaded and encoded as MP3.'}
              </p>
              <div className="mix-credits-group">
                <strong>{tr ? 'CC0 · Kamu malı adanması' : 'CC0 · Public Domain Dedication'}</strong>
                <p>{tr ? 'Kuşlar' : 'Birds'}: “Birds” · kvgarlic{tr ? ', düzenleme: ' : ', edited by '}Porrumentzio (freesound.org/people/kvgarlic/sounds/156826)</p>
                <p>{tr ? 'Orman esintisi' : 'Forest breeze'}: “Wind” · felix.blume{tr ? ', düzenleme: ' : ', edited by '}Porrumentzio (freesound.org/people/felix.blume/sounds/217506)</p>
                <p>{tr ? 'Dere' : 'Stream'}: “Stream” · gluckose (freesound.org/people/gluckose/sounds/333987)</p>
                <p>{tr ? 'Lisans' : 'License'} · creativecommons.org/publicdomain/zero/1.0</p>
              </div>
              <div className="mix-credits-group">
                <strong>{tr ? 'Kamu malı (Blanket listesine göre)' : 'Public Domain (as listed by Blanket)'}</strong>
                <p>{tr ? 'Kafe' : 'Café'}: “Restaurant Ambiance” · stephan (soundbible.com/1664-Restaurant-Ambiance.html)</p>
                <p>{tr ? 'Şömine' : 'Fireplace'}: “Fireplace” · ezwa (soundbible.com/1543-Fireplace.html)</p>
                <p>{tr ? 'Yaz gecesi' : 'Summer night'}: “Crickets Chirping At Night” · Lisa Redfern (soundbible.com/2083-Crickets-Chirping-At-Night.html)</p>
                <p>{tr ? 'Kaynak listesi' : 'Source index'} · github.com/rafaelmardojai/blanket (SOUNDS_LICENSING.md)</p>
              </div>
              <div className="mix-credits-group">
                <strong>{tr ? 'Yumuşak piyano · CC BY 3.0' : 'Soft piano · CC BY 3.0'}</strong>
                <p>
                  {tr
                    ? 'Alexander Holm’un “Salamander Grand Piano V3” örnekleriyle hazırlanmış özgün MINE düzenlemesi (C3, C4, C5 örnekleri yeniden örneklenmiş, dizilmiş, filtrelenmiş ve yankıyla karıştırılmıştır).'
                    : 'Original MINE arrangement using “Salamander Grand Piano V3” by Alexander Holm (C3, C4, C5 samples resampled, sequenced, filtered and mixed with reverb).'}
                </p>
                <p>creativecommons.org/licenses/by/3.0 · github.com/Tonejs/audio (salamander)</p>
              </div>
              <div className="mix-credits-group">
                <strong>{tr ? 'Yerel sentez' : 'Local synthesis'}</strong>
                <p>
                  {tr
                    ? 'Dalgalar, yağmur, uzak gök gürültüsü, ortam tonu ve kahverengi gürültü cihazında yerel olarak üretilir.'
                    : 'Waves, rain, thunder, ambient tones and brown noise synthesized locally on your device.'}
                </p>
              </div>
            </div>
            <div className="mix-credits-footer">
              <button
                type="button"
                id="btn-sound-credits-back"
                className="mix-done"
                onClick={() => setShowCredits(false)}
              >
                {tr ? 'Atmosfere dön' : 'Back to sounds'}
              </button>
            </div>
          </div>
        ) : (
          <>
        <div className="mix-tabs">
          {(tr
            ? ['Hazır Atmosferler', 'Sesleri Karıştır', 'Favorilerim']
            : ['Presets', 'Mix sounds', 'Favorites']
          ).map((text, i) => (
            <button key={i} aria-pressed={tab === i} onClick={() => choose(i)}>
              {text}
            </button>
          ))}
        </div>
        <div className="mix-scroll" key={tab}>
          {tab === 0 &&
            presets.map(({ title, layers }) => {
              const Icon = icons[Object.keys(layers)[0] as Sound];
              return (
                <button
                  className="mix-row"
                  key={title[0]}
                  aria-pressed={same(layers)}
                  onClick={() => apply(layers)}
                >
                  <Icon size={21} />
                  <span>
                    {title[l]}
                    <small>{describe(layers)}</small>
                  </span>
                  {same(layers) && <Check size={17} />}
                </button>
              );
            })}
          {tab === 1 && (
            <>
              <div className="mix-count">
                <span>{tr ? 'Aynı anda en fazla 4 ses' : 'Up to 4 sounds at once'}</span>
                <span>
                  {active} / {maxLayers}
                </span>
              </div>
              {sounds.map((key) => {
                const Icon = icons[key],
                  level = mix.layers[key],
                  on = level !== undefined;
                return (
                  <div className="mix-track" key={key}>
                    <button
                      data-sound={key}
                      aria-pressed={on}
                      disabled={!on && !available}
                      onClick={() => apply(toggleLayer(mix.layers, key))}
                    >
                      <Icon size={18} />
                      {labels[key][l]}
                    </button>
                    {on && (
                      <input
                        type="range"
                        min="0"
                        max="100"
                        aria-label={labels[key][l]}
                        value={level}
                        onChange={(e) => apply({ ...mix.layers, [key]: e.currentTarget.valueAsNumber })}
                      />
                    )}
                  </div>
                );
              })}
            </>
          )}
          {tab === 2 && (
            <>
              <form
                className="mix-save"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!naming || !active || favorites.some((f) => f.name === naming)) return;
                  save([{ name: naming, layers: mix.layers }, ...favorites]);
                  setName('');
                }}
              >
                <small>
                  {active
                    ? describe(mix.layers)
                    : tr
                      ? 'Önce bir atmosfer veya ses seç.'
                      : 'Select a preset or a sound first.'}
                </small>
                <input
                  type="text"
                  aria-label={tr ? 'Karışım adı' : 'Mix name'}
                  placeholder={tr ? 'Karışımına isim ver' : 'Name your mix'}
                  maxLength={36}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <button disabled={!active || !naming || favorites.some((f) => f.name === naming)}>
                  <Heart size={16} />
                  {tr ? 'Kaydet' : 'Save'}
                </button>
                {favorites.some((f) => f.name === naming) && (
                  <small>{tr ? 'Bu isim zaten var.' : 'Name already taken.'}</small>
                )}
              </form>
              {!favorites.length && (
                <p>
                  {tr ? 'Kaydettiğin karışımlar bu cihazda görünür.' : 'Saved mixes appear on this device.'}
                </p>
              )}
              {favorites.map((f) => (
                <div key={f.name} className="mix-favorite">
                  <button className="mix-row" aria-pressed={same(f.layers)} onClick={() => apply(f.layers)}>
                    <Heart size={18} />
                    <span>
                      {f.name}
                      <small>{describe(f.layers)}</small>
                    </span>
                  </button>
                  <button
                    aria-label={(tr ? 'Sil ' : 'Remove ') + f.name}
                    onClick={() => save(favorites.filter((x) => x !== f))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </>
          )}
          <button
            type="button"
            id="btn-sound-credits"
            className="mix-credits-trigger"
            onClick={() => setShowCredits(true)}
          >
            {tr ? 'Ses kaynakları' : 'Sound credits'}
          </button>
        </div>
        {error && <p role="status">{error}</p>}
        {paused && <p>{tr ? 'Sesler sayaçla birlikte devam edecek.' : 'Audio resumes with the timer.'}</p>}
        <div className="mix-master">
          <button
            aria-label={tr ? 'Sessiz' : 'Mute'}
            aria-pressed={mix.muted}
            onClick={() => change({ ...mix, muted: !mix.muted })}
          >
            {mix.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          <input
            aria-label={tr ? 'Genel ses' : 'Master volume'}
            type="range"
            min="0"
            max="100"
            value={mix.volume}
            onChange={(e) => change({ ...mix, volume: e.currentTarget.valueAsNumber, muted: false })}
          />
          <button onClick={() => choose(2)} aria-label={tr ? 'Favorilere ekle' : 'Add to favorites'}>
            <Heart size={18} />
          </button>
          <button className="mix-done" onClick={dismiss}>
            {tr ? 'Bitti' : 'Done'}
          </button>
        </div>
          </>
        )}
      </div>
    </dialog>
  );
}
