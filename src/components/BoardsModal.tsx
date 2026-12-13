import React, { useRef, useState } from 'react';
import {
  Check,
  Cloud,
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
import { BOARD_TEMPLATES, type BoardTemplateId } from '../data/templates';
import { t } from '../i18n/translations';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface BoardsModalProps {
  lang: Language;
  boards: BoardState[];
  activeBoardId: string;
  onClose: () => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (withSample: boolean) => void;
  onCreateBoardFromTemplate: (templateId: BoardTemplateId) => void;
  onRenameActiveBoard: (title: string) => void;
  onUpdateActivePeriod: (periodLabel: string) => void;
  onClearActiveBoard: () => void;
  onDeleteBoard: (boardId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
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
  onCreateBoardFromTemplate,
  onRenameActiveBoard,
  onUpdateActivePeriod,
  onClearActiveBoard,
  onDeleteBoard,
  onExportBackup,
  onImportBackup,
  onOpenLegal,
  onOpenProWaitlist,
}) => {
  const activeBoard = boards.find((b) => b.id === activeBoardId) || boards[0];
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const isTr = lang === 'tr';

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
      <div ref={dialogRef} className="modal-card" id="boards-manager-modal" style={{ maxWidth: 700 }}>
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
          {/* Active Board Rename, Period Label & Clear Bar */}
          {activeBoard && (
            <div className="board-active-editor">
              <div className="field-group" style={{ flex: 1.4, minWidth: 180 }}>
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

              <div className="field-group" style={{ flex: 0.9, minWidth: 130 }}>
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

          {/* 6 Evergreen Starter Templates (Year-Independent Concepts) */}
          <div className="boards-templates-section" id="boards-templates-section">
            <span className="field-label" style={{ marginBottom: 8, display: 'block' }}>
              {isTr ? 'Hazır Konsept Şablonla Yeni Pano Başlat (6)' : 'Start A New Board From Concept Template (6)'}
            </span>
            <div className="boards-templates-grid">
              {BOARD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  id={`btn-create-tpl-${tpl.id}`}
                  type="button"
                  className="boards-template-card"
                  onClick={() => {
                    onCreateBoardFromTemplate(tpl.id);
                    onClose();
                  }}
                >
                  <span className="boards-template-swatch" style={{ backgroundColor: tpl.swatch }} />
                  <span className="boards-template-meta">
                    <strong>{isTr ? tpl.nameTr : tpl.nameEn}</strong>
                    <small>{isTr ? tpl.badgeTr : tpl.badgeEn}</small>
                  </span>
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
                        {board.periodLabel && (
                          <span className="board-period-badge">{board.periodLabel}</span>
                        )}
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

          {onOpenProWaitlist && (
            <div className="boards-pro-sync-card" id="boards-pro-sync-card">
              <div className="boards-pro-sync-copy">
                <Cloud size={16} />
                <div>
                  <strong>
                    {isTr
                      ? 'PC ↔ Telefon Bulut Senkron (Yakında)'
                      : 'Desktop ↔ Phone Cloud Sync (Coming Soon)'}
                  </strong>
                  <span>
                    {isTr
                      ? 'Otomatik yedekleme, sınırsız pano ve filigransız 4K için erken erişim listesine katıl.'
                      : 'Join early access for live cloud sync, iPhone 7-day protection & watermark-free 4K.'}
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
