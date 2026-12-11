import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  FolderPlus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BOARD_RATIOS, type BoardState, type Language } from '../types/board';
import { resolveBoardTheme } from '../data/themes';
import { t } from '../i18n/translations';
import { useFocusTrap } from '../hooks/useFocusTrap';

interface BoardsModalProps {
  lang: Language;
  boards: BoardState[];
  activeBoardId: string;
  onClose: () => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (withSample: boolean) => void;
  onRenameActiveBoard: (title: string) => void;
  onClearActiveBoard: () => void;
  onDeleteBoard: (boardId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export const BoardsModal: React.FC<BoardsModalProps> = ({
  lang,
  boards,
  activeBoardId,
  onClose,
  onSelectBoard,
  onCreateBoard,
  onRenameActiveBoard,
  onClearActiveBoard,
  onDeleteBoard,
  onExportBackup,
  onImportBackup,
}) => {
  const activeBoard = boards.find((b) => b.id === activeBoardId) || boards[0];
  const [titleInput, setTitleInput] = useState(activeBoard?.title || 'MINE 2027');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const handleSwitch = (board: BoardState) => {
    onSelectBoard(board.id);
    setTitleInput(board.title);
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
      <div ref={dialogRef} className="modal-card" id="boards-manager-modal" style={{ maxWidth: 680 }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{t(lang, 'boardsTitle')}</h2>
            <p className="control-hint" style={{ marginTop: 3 }}>
              {t(lang, 'boardsSub')}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Active Board Rename & Clear Bar */}
          {activeBoard && (
            <div className="board-active-editor">
              <div className="field-group" style={{ flex: 1 }}>
                <label className="field-label" htmlFor="active-board-title-input">
                  <span>{t(lang, 'boardRenameLabel')}</span>
                </label>
                <input
                  id="active-board-title-input"
                  type="text"
                  className="text-input"
                  value={titleInput}
                  onChange={(e) => {
                    setTitleInput(e.target.value);
                    onRenameActiveBoard(e.target.value);
                  }}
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
                        {isActive && (
                          <span className="board-active-pill">
                            <Check size={11} />
                            {t(lang, 'boardActiveBadge')}
                          </span>
                        )}
                      </div>
                      <span className="board-list-sub">
                        {board.items.length} {t(lang, 'boardItemsLabel')} ·{' '}
                        {lang === 'tr' ? ratio.labelTr : ratio.labelEn} ({ratio.ratioLabel})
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
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-primary" onClick={onClose}>
            {t(lang, 'galleryDoneBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
