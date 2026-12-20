import { useState } from 'react';
import type { Language } from '../types/board';
import type { NoteFill } from '../utils/noteStyle';
import { t, formatPercent } from '../i18n/translations';

const palette = [
  '#F7F6F2', '#E7DFD3', '#EECFB7', '#F0C5BD', '#EACDDC', '#DCD1E9',
  '#D2DDEE', '#C2DEE1', '#CBE1D3', '#D9E2BB', '#F2E3AD', '#CEBAB0',
];

export function NoteFillPicker({ lang, fill, onChange, editing = false }: {
  lang: Language;
  fill: NoteFill;
  onChange: (fill: NoteFill) => void;
  editing?: boolean;
}) {
  const tr = lang === 'tr';
  const active = fill.textBg === 'custom';
  const color = fill.textBgColor || palette[1];
  const opacity = Math.round((fill.textBgOpacity ?? 1) * 100);
  const [hex, setHex] = useState(color);
  const select = (value: string) => {
    setHex(value);
    onChange({ textBg: 'custom', textBgColor: value, textBgOpacity: opacity ? opacity / 100 : 1 });
  };
  return <div className="field-group mine-fill">
    <span className="field-label">{tr ? 'Yazı zemini' : 'Text background'}</span>
    <div className="mine-presets">
      {([['paper','textBgPaper'], ['dark','textBgDark'], ['none','textBgNone']] as const).map(([id,key]) =>
        <button type="button" key={id} id={editing ? 'edit-bg-' + id : undefined}
          aria-pressed={fill.textBg === id}
          className={'shape-btn' + (fill.textBg === id ? ' active' : '')}
          onClick={() => onChange({ textBg: id, textBgOpacity: 1, textBgColor: undefined })}>
          {t(lang,key)}
        </button>)}
    </div>
    <div className="mine-palette">
      {palette.map(c => <button key={c} type="button" aria-label={c}
        aria-pressed={active && c === color.toUpperCase()} style={{backgroundColor:c}}
        onClick={() => select(c)} />)}
    </div>
    <div className="mine-fill-row">
      <input type="color" value={color} aria-label={tr ? 'Özel renk' : 'Custom color'}
        onChange={e => select(e.target.value.toUpperCase())} />
      <input aria-label="HEX" className="mine-hex" value={hex} maxLength={7} spellCheck={false}
        onFocus={e => e.target.select()}
        onBlur={() => setHex(color)}
        onChange={e => {
          const raw = e.target.value.trim();
          if (/^#?[a-f0-9]{6}$/i.test(raw)) select('#' + raw.replace('#','').toUpperCase());
          else setHex(raw);
        }} />
      {fill.textBg !== 'none' && <>
        <input type="range" className="range-slider" min="0" max="100" value={opacity}
          aria-label={tr ? 'Zemin opaklığı' : 'Background opacity'}
          onChange={e => onChange({...fill, textBgOpacity: Number(e.target.value) / 100})}/>
        <output>{formatPercent(opacity, lang)}</output>
      </>}
    </div>
  </div>;
}
