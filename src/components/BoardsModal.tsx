import React, { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  Eraser,
  FolderPlus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BOARD_RATIOS, type BoardState, type Language } from '../types/board';
import { resolveBoardTheme } from '../data/themes';
import {
  BOARD_TEMPLATES,
  getTemplateSlotThumbUrl,
  type BoardTemplateId,
} from '../data/templates';
import { t } from '../i18n/translations';
import { useFocusTrap } from '../hooks/useFocusTrap';

const BOARD_YEAR_OPTIONS = [2026, 2027, 2028, 2029, 2030] as const;

interface BoardsModalProps {
  lang: Language;
  boards: BoardState[];
  activeBoardId: string;
  onClose: () => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (withSample: boolean) => void;
  onDuplicateActiveBoard?: () => void;
  onCreateBoardFromTemplate: (templateId: BoardTemplateId) => void;
  onRenameActiveBoard: (title: string) => void;
  onUpdateActivePeriod: (periodLabel: string) => void;
  onUpdateActiveYear?: (year: number) => void;
  onClearActiveBoard: () => void;
  onDeleteBoard: (boardId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetAllData?: () => void;
  onOpenLegal: (tab: 'privacy' | 'terms') => void;
  onOpenProWaitlist?: (source: string) => void;
}

export const BoardsModal: React.FC<BoardsModalProps> = ({
  lang,
  boards,
  activeBoardId,
  onClose,
  onSelectBoard,
  onCreateBoard,
  onDuplicateActiveBoard,
  onCreateBoardFromTemplate,
  onRenameActiveBoard,
  onUpdateActivePeriod,
  onUpdateActiveYear,
  onClearActiveBoard,
  onDeleteBoard,
  onExportBackup,
  onImportBackup,
  onResetAllData,
  onOpenLegal,
  onOpenProWaitlist,
}) => {
  const activeBoard = boards.find((b) => b.id === activeBoardId) || boards[0];
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const importRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const isTr = lang === 'tr';
  const baseUrl = import.meta.env.BASE_URL || './';

  const handleSwitch = (board: BoardState) => {
    onSelectBoard(board.id);
    setConfirmClear(false);
    setConfirmDeleteId(null);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'boardsTitle')}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={dialogRef} className="modal-card" id="boards-manager-modal" style={{ maxWidth: 740 }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{t(lang, 'boardsTitle')}</h2>
            <p className="control-hint" style={{ marginTop: 3 }}>
              {t(lang, 'boardsSub')}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Active Board Rename, Year, Period Label & Clear/Duplicate Bar */}
          {activeBoard && (
            <div className="board-active-editor">
              <div className="field-group" style={{ flex: 1.4, minWidth: 165 }}>
                <label className="field-label" htmlFor="active-board-title-input">
                  <span>{t(lang, 'boardRenameLabel')}</span>
                </label>
                <input
                  id="active-board-title-input"
                  type="text"
                  className="text-input"
                  value={activeBoard.title}
                  onChange={(e) => onRenameActiveBoard(e.target.value)}
                />
              </div>

              {onUpdateActiveYear && (
                <div className="field-group" style={{ flex: 0.48, minWidth: 88 }}>
                  <label className="field-label" htmlFor="active-board-year-select">
                    <span>{isTr ? 'Yıl' : 'Year'}</span>
                  </label>
                  <select
                    id="active-board-year-select"
                    className="text-input"
                    value={activeBoard.year}
                    onChange={(e) => onUpdateActiveYear(Number(e.target.value))}
                  >
                    {BOARD_YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="field-group" style={{ flex: 0.85, minWidth: 120 }}>
                <label className="field-label" htmlFor="active-board-period-input">
                  <span>{isTr ? 'Dönem / Etiket' : 'Period / Tag'}</span>
                </label>
                <input
                  id="active-board-period-input"
                  type="text"
                  className="text-input"
                  placeholder={String(activeBoard.year)}
                  maxLength={32}
                  value={activeBoard.periodLabel ?? ''}
                  onChange={(e) => onUpdateActivePeriod(e.target.value)}
                />
              </div>

              <div className="board-active-actions">
                {onDuplicateActiveBoard && (
                  <button
                    id="btn-duplicate-board"
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      onDuplicateActiveBoard();
                      onClose();
                    }}
                    title={isTr ? 'Aktif panonun kopyasını oluştur' : 'Duplicate active board'}
                  >
                    <Copy size={14} />
                    <span>{isTr ? 'Kopyala' : 'Duplicate'}</span>
                  </button>
                )}

                {!confirmClear ? (
                  <button
                    id="btn-clear-board-ask"
                    type="button"
                    className="btn-secondary"
                    disabled={activeBoard.items.length === 0}
                    onClick={() => setConfirmClear(true)}
                  >
                    <Eraser size={14} />
                    <span>{t(lang, 'boardClearBtn')}</span>
                  </button>
                ) : (
                  <button
                    id="btn-clear-board-confirm"
                    type="button"
                    className="btn-danger"
                    onClick={() => {
                      onClearActiveBoard();
                      setConfirmClear(false);
                    }}
                  >
                    <Trash2 size={14} />
                    <span>{t(lang, 'boardClearConfirm')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Create New Board Row */}
          <div className="boards-create-row">
            <button
              id="btn-create-blank-board"
              type="button"
              className="btn-primary"
              onClick={() => {
                onCreateBoard(false);
                onClose();
              }}
            >
              <FolderPlus size={14} />
              <span>{t(lang, 'newBoardBlankBtn')}</span>
            </button>
            <button
              id="btn-create-sample-board"
              type="button"
              className="btn-secondary"
              onClick={() => {
                onCreateBoard(true);
                onClose();
              }}
            >
              <Sparkles size={14} />
              <span>{t(lang, 'newBoardSampleBtn')}</span>
            </button>
          </div>

          {/* 6 Evergreen Starter Templates with Real Visual Miniature Previews */}
          <div className="boards-templates-section" id="boards-templates-section">
            <div className="boards-templates-head">
              <span className="field-label" style={{ marginBottom: 0 }}>
                {isTr ? 'Hazır Konsept Şablonla Başlat (6)' : 'Start From Visual Concept Template (6)'}
              </span>
              <span className="boards-templates-safe-note">
                {isTr
                  ? 'Yeni pano açar · mevcut panon korunur'
                  : 'Opens as a new board · keeps your current board safe'}
              </span>
            </div>
            <div className="boards-templates-grid boards-templates-grid--visual">
              {BOARD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  id={`btn-create-tpl-${tpl.id}`}
                  type="button"
                  className="boards-template-card boards-template-card--visual"
                  onClick={() => {
                    onCreateBoardFromTemplate(tpl.id);
                    onClose();
                  }}
                >
                  <div
                    className="boards-template-preview"
                    style={{ backgroundColor: tpl.swatch }}
                    aria-hidden="true"
                  >
                    {tpl.slots.map((slot, sIdx) => (
                      <img
                        key={slot.slotKey}
                        src={getTemplateSlotThumbUrl(slot.source, baseUrl)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className={`tpl-mini-slot tpl-mini-slot-${sIdx}`}
                      />
                    ))}
                    <span className="tpl-mini-badge">
                      {isTr ? tpl.badgeTr : tpl.badgeEn}
                    </span>
                  </div>
                  <div className="boards-template-meta boards-template-meta--visual">
                    <strong>{isTr ? tpl.nameTr : tpl.nameEn}</strong>
                    <small>{isTr ? tpl.headlineTr : tpl.headlineEn}</small>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* All Saved Boards List */}
          <div className="boards-list">
            {boards.map((board) => {
              const isActive = board.id === activeBoardId;
              const theme = resolveBoardTheme(board);
              const ratio = BOARD_RATIOS[board.ratioId] || BOARD_RATIOS.desktop;
              const isConfirmingDelete = confirmDeleteId === board.id;

              return (
                <div
                  key={board.id}
                  className={`board-list-card ${isActive ? 'active' : ''}`}
                >
                  <button
                    id={`select-board-${board.id}`}
                    type="button"
                    className="board-list-main"
                    onClick={() => handleSwitch(board)}
                  >
                    <span
                      className="board-list-swatch"
                      style={{ backgroundColor: theme.swatch }}
                    />
                    <div className="board-list-meta">
                      <div className="board-list-title-row">
                        <span className="board-list-title">{board.title}</span>
                        <span className="board-period-badge">
                          {board.periodLabel || board.year}
                        </span>
                        {isActive && (
                          <span className="board-active-pill">
                            <Check size={11} />
                            {t(lang, 'boardActiveBadge')}
                          </span>
                        )}
                      </div>
                      <span className="board-list-sub">
                        {board.items.length} {t(lang, 'boardItemsLabel')} ·{' '}
                        {isTr ? ratio.labelTr : ratio.labelEn} ({ratio.ratioLabel})
                      </span>
                    </div>
                  </button>

                  {boards.length > 1 &&
                    (!isConfirmingDelete ? (
                      <button
                        id={`delete-board-${board.id}`}
                        type="button"
                        className="icon-btn danger-icon"
                        title={t(lang, 'boardDeleteBtn')}
                        onClick={() => setConfirmDeleteId(board.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    ) : (
                      <button
                        id={`confirm-delete-board-${board.id}`}
                        type="button"
                        className="btn-danger"
                        style={{ height: 32, padding: '0 10px', fontSize: 11.5, whiteSpace: 'nowrap' }}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteBoard(board.id);
                        }}
                      >
                        <Trash2 size={13} />
                        <span>{t(lang, 'boardDeleteConfirm')}</span>
                      </button>
                    ))}
                </div>
              );
            })}
          </div>

          {/* Local JSON Backup & Cross-Device Transfer */}
          <div className="boards-backup-strip">
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportBackup(file);
                  e.target.value = '';
                }
              }}
            />
            <button
              id="btn-export-json-backup"
              type="button"
              className="btn-secondary"
              onClick={onExportBackup}
            >
              <Download size={14} />
              <span>{t(lang, 'boardBackupExport')}</span>
            </button>
            <button
              id="btn-import-json-backup"
              type="button"
              className="btn-secondary"
              onClick={() => importRef.current?.click()}
            >
              <Upload size={14} />
              <span>{t(lang, 'boardBackupImport')}</span>
            </button>
          </div>

          {onResetAllData && (
            <div className="boards-reset-all-strip" id="boards-reset-all-strip">
              {!confirmResetAll ? (
                <button
                  id="btn-reset-all-data"
                  type="button"
                  className="btn-secondary"
                  style={{
                    width: '100%',
                    height: 36,
                    fontSize: 12.5,
                    color: '#991B1B',
                    borderColor: 'rgba(185, 28, 28, 0.25)',
                    background: 'rgba(254, 242, 242, 0.65)',
                  }}
                  onClick={() => setConfirmResetAll(true)}
                >
                  <Trash2 size={13} />
                  <span>
                    {isTr
                      ? 'Bu Cihazdaki Tüm Yaptıklarımı Sil'
                      : 'Delete All My Data on This Device'}
                  </span>
                </button>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid rgba(185, 28, 28, 0.28)',
                    background: '#FEF2F2',
                  }}
                >
                  <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, color: '#7F1D1D' }}>
                    {isTr
                      ? 'Bu cihazdaki tüm panoların, fotoğrafların, aylık planların, astroloji profilin, ses kayıtların ve mektupların kalıcı olarak silinecek. Emin misin?'
                      : 'All boards, photos, monthly plans, astrology profile, voice recordings, and letters on this device will be permanently deleted. Are you sure?'}
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      id="btn-reset-all-data-cancel"
                      type="button"
                      className="btn-secondary"
                      style={{ flex: 1, height: 34, fontSize: 12 }}
                      onClick={() => setConfirmResetAll(false)}
                    >
                      {isTr ? 'Vazgeç' : 'Cancel'}
                    </button>
                    <button
                      id="btn-reset-all-data-confirm"
                      type="button"
                      className="btn-primary"
                      style={{
                        flex: 1,
                        height: 34,
                        fontSize: 12,
                        background: '#B91C1C',
                        borderColor: '#B91C1C',
                        color: '#FFF',
                      }}
                      onClick={() => {
                        setConfirmResetAll(false);
                        onResetAllData();
                      }}
                    >
                      <Trash2 size={13} />
                      <span>{isTr ? 'Evet, Hepsini Sil' : 'Yes, Delete Everything'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {onOpenProWaitlist && (
            <div className="boards-pro-sync-card" id="boards-pro-sync-card">
              <div className="boards-pro-sync-copy">
                <Cloud size={16} />
                <div>
                  <strong>
                    {isTr
                      ? 'PC ↔ Telefon Bulut Senkronizasyonu (Yakında)'
                      : 'Desktop ↔ Phone Cloud Sync (Coming Soon)'}
                  </strong>
                  <span>
                    {isTr
                      ? 'Otomatik bulut yedekleme ve cihazlar arası eşitleme için erken erişim listesine katıl.'
                      : 'Join the early-access list for automatic cloud backup and multi-device sync.'}
                  </span>
                </div>
              </div>
              <button
                id="btn-boards-pro-waitlist"
                type="button"
                className="btn-secondary"
                style={{ height: 34, fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => {
                  onClose();
                  onOpenProWaitlist('boards_modal');
                }}
              >
                <Sparkles size={13} />
                <span>{isTr ? 'Erken Erişim' : 'Early Access'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="modal-footer boards-modal-footer">
          <div className="legal-inline-links">
            <ShieldCheck size={13} />
            <button
              id="btn-boards-open-privacy"
              type="button"
              className="legal-text-link"
              onClick={() => {
                onClose();
                onOpenLegal('privacy');
              }}
            >
              {isTr ? 'Gizlilik Politikası' : 'Privacy Policy'}
            </button>
            <span aria-hidden="true">·</span>
            <button
              id="btn-boards-open-terms"
              type="button"
              className="legal-text-link"
              onClick={() => {
                onClose();
                onOpenLegal('terms');
              }}
            >
              {isTr ? 'Kullanım Koşulları' : 'Terms of Use'}
            </button>
          </div>

          <button type="button" className="btn-primary" onClick={onClose}>
            {t(lang, 'galleryDoneBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
