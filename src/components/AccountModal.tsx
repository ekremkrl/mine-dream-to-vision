import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { Language } from '../types/board';
import { LAUNCH_CONFIG, isCloudAuthConfigured } from '../config/launch';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { CloudSyncState } from '../utils/cloudSync';
import {
  checkUsernameAvailable,
  normalizeUsername,
  signInWithEmail,
  signInWithGoogle,
  signOutCloud,
  signUpWithUsername,
  updateCloudUsername,
  validateUsername,
  type CloudUserProfile,
} from '../utils/supabaseClient';
import { deleteCloudAccount, type DeleteAccountErrorCode } from '../utils/cloudSync';

interface AccountModalProps {
  lang: Language;
  user: CloudUserProfile | null;
  syncState: CloudSyncState;
  lastSyncedAt: string | null;
  boardCount: number;
  onUserChange: (user: CloudUserProfile | null) => void;
  onSyncNow: () => Promise<void>;
  /** Kept for API compatibility; legal links now open the static pages in a new tab */
  onOpenPrivacy?: () => void;
  onClose: () => void;
}

/** User-facing copy for a failed / unconfirmed account deletion. Never implies success. */
export function deleteAccountErrorMessage(code: DeleteAccountErrorCode, isTr: boolean): string {
  switch (code) {
    case 'SESSION_EXPIRED':
    case 'NOT_SIGNED_IN':
      return isTr
        ? 'Oturumun sona ermiş. Tekrar giriş yapıp yeniden dene. Hesabın silinmedi.'
        : 'Your session has expired. Sign in again and retry. Your account was not deleted.';
    case 'PARTIAL_DELETE':
      return isTr
        ? 'Silme işlemi yarıda kaldı ve hesabın henüz silinmedi. Lütfen tekrar dene; sorun sürerse minedreamtovision@gmail.com adresine yaz.'
        : 'Deletion did not finish and your account has not been deleted yet. Please retry; if it keeps failing, email minedreamtovision@gmail.com.';
    case 'SERVICE_UNAVAILABLE':
      return isTr
        ? 'Silme servisine şu an ulaşılamıyor. Hesabın silinmedi. Biraz sonra tekrar dene veya minedreamtovision@gmail.com adresine yaz.'
        : 'The deletion service is unavailable right now. Your account was not deleted. Retry later or email minedreamtovision@gmail.com.';
    case 'CLOUD_NOT_CONFIGURED':
      return isTr ? 'Bulut hesabı bu cihazda etkin değil.' : 'Cloud Account is not enabled on this device.';
    default:
      return isTr
        ? 'Silme işlemi doğrulanamadı; hesabının silindiğini varsayma. Tekrar dene veya minedreamtovision@gmail.com adresine yaz.'
        : 'Deletion could not be confirmed, so do not assume your account is gone. Retry or email minedreamtovision@gmail.com.';
  }
}

export const AccountModal: React.FC<AccountModalProps> = ({
  lang,
  user,
  syncState,
  lastSyncedAt,
  boardCount,
  onUserChange,
  onSyncNow,
  onClose,
}) => {
  const isTr = lang === 'tr';
  const configured = isCloudAuthConfigured();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, true);

  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [usernameAvail, setUsernameAvail] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingHandle, setEditingHandle] = useState(false);
  const [handleDraft, setHandleDraft] = useState(user?.username || '');

  useEffect(() => {
    setHandleDraft(user?.username || '');
  }, [user?.username]);

  // Debounced username availability check during sign-up
  useEffect(() => {
    if (!configured || mode !== 'signup' || user) {
      setUsernameAvail('idle');
      return;
    }
    const check = validateUsername(username);
    if (!check.ok) {
      setUsernameAvail('idle');
      return;
    }
    setUsernameAvail('checking');
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkUsernameAvailable(check.username).then((ok) => {
        if (!cancelled) setUsernameAvail(ok ? 'available' : 'taken');
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [configured, mode, username, user]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const formatUsernameError = (code: string): string => {
    if (code === 'USERNAME_TOO_SHORT') {
      return isTr ? 'Kullanıcı adı en az 3 karakter olmalı.' : 'Username must be at least 3 characters.';
    }
    if (code === 'USERNAME_TOO_LONG') {
      return isTr ? 'Kullanıcı adı en fazla 24 karakter olabilir.' : 'Username can be at most 24 characters.';
    }
    if (code === 'USERNAME_INVALID_CHARS') {
      return isTr
        ? 'Yalnızca küçük harf (a-z), rakam (0-9) ve alt çizgi (_) kullanabilirsin.'
        : 'Use only lowercase letters (a-z), numbers (0-9), and underscores (_).';
    }
    if (code === 'USERNAME_RESERVED') {
      return isTr ? 'Bu kullanıcı adı ayrılmış, lütfen başka bir ad seç.' : 'This username is reserved. Please pick another.';
    }
    if (code === 'USERNAME_TAKEN') {
      return isTr ? 'Bu kullanıcı adı zaten alınmış.' : 'This username is already taken.';
    }
    return code;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg(
        isTr
          ? 'Bulut hesabı bu ortamda henüz bağlanmadı. Üyeliksiz modda güvenle devam edebilirsin.'
          : 'Cloud accounts are not connected in this environment yet. You can continue locally.'
      );
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      setErrorMsg(isTr ? 'Geçerli bir e-posta adresi gir.' : 'Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg(isTr ? 'Şifre en az 6 karakter olmalı.' : 'Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const res = await signUpWithUsername({ username, email, password });
        if (!res.ok) {
          setErrorMsg(formatUsernameError(res.error));
          return;
        }
        if (res.needsEmailConfirm) {
          setInfoMsg(
            isTr
              ? 'Doğrulama bağlantısı e-posta adresine gönderildi. Onayladıktan sonra giriş yapabilirsin.'
              : 'Verification link sent to your email. Confirm it and sign in.'
          );
          return;
        }
        if (res.user) {
          onUserChange(res.user);
          onClose();
        }
      } else {
        const res = await signInWithEmail({ email, password });
        if (!res.ok) {
          setErrorMsg(
            isTr ? 'E-posta veya şifre hatalı. Lütfen kontrol et.' : 'Invalid email or password.'
          );
          return;
        }
        onUserChange(res.user);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    if (!configured) return;
    setBusy(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setErrorMsg(isTr ? 'Google ile giriş başlatılamadı.' : 'Could not start Google sign-in.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUsername = async () => {
    if (!user) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const res = await updateCloudUsername(user.id, handleDraft);
      if (!res.ok) {
        setErrorMsg(formatUsernameError(res.error));
        return;
      }
      onUserChange({ ...user, username: res.username, displayName: res.username });
      setEditingHandle(false);
      setInfoMsg(isTr ? 'Kullanıcı adın güncellendi.' : 'Username updated.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOutCloud();
      onUserChange(null);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await deleteCloudAccount();
      if (!res.ok) {
        setErrorMsg(deleteAccountErrorMessage(res.error, isTr));
        return;
      }
      setConfirmDelete(false);
      onUserChange(null);
      setInfoMsg(
        isTr
          ? 'Bulut hesabın ve buluttaki verilerin silindi. Bu cihazdaki panoların yerinde duruyor.'
          : 'Your cloud account and cloud data were deleted. Boards on this device are still here.'
      );
    } finally {
      setBusy(false);
    }
  };

  const syncBadgeLabel =
    syncState === 'syncing'
      ? isTr
        ? 'Eşitleniyor...'
        : 'Syncing...'
      : syncState === 'synced'
        ? isTr
          ? 'Bulutla Eşitlendi'
          : 'Synced to Cloud'
        : syncState === 'offline'
          ? isTr
            ? 'Çevrimdışı (Yerel Güvende)'
            : 'Offline (Safe Locally)'
          : syncState === 'error'
            ? isTr
              ? 'Eşitleme Bekliyor'
              : 'Sync Pending'
            : isTr
              ? 'Hazır'
              : 'Ready';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        id="account-modal-card"
        className="modal-card account-modal-card"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="account-modal-title" className="modal-title">
              {user
                ? `@${user.username}`
                : isTr
                  ? 'Bulut Hesabı (İsteğe Bağlı)'
                  : 'Cloud Account (Optional)'}
            </h2>
            <p className="modal-subtitle">
              {user
                ? isTr
                  ? 'Panoların ve şifreli mühürlü mektubun cihazların arasında eşitlenir.'
                  : 'Your boards and encrypted sealed letter sync across your devices.'
                : isTr
                  ? 'Hesap açmadan kullanmaya devam edebilirsin. Hesap açarsan panoların buluta da yedeklenir.'
                  : 'You can keep using MINE without an account. If you sign up, your boards are also backed up to the cloud.'}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label={isTr ? 'Kapat' : 'Close'}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body account-modal-body">
          {!user ? (
            <>
              <div className="account-mode-tabs" role="tablist">
                <button
                  id="btn-account-tab-signup"
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  className={`account-mode-tab ${mode === 'signup' ? 'active' : ''}`}
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                >
                  {isTr ? 'Hesap Oluştur' : 'Create Account'}
                </button>
                <button
                  id="btn-account-tab-signin"
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  className={`account-mode-tab ${mode === 'signin' ? 'active' : ''}`}
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                >
                  {isTr ? 'Giriş Yap' : 'Sign In'}
                </button>
              </div>

              {configured && LAUNCH_CONFIG.enableGoogleOAuth && (
                <>
                  <button
                    id="btn-account-google"
                    type="button"
                    className="account-google-btn"
                    disabled={busy}
                    onClick={handleGoogleLogin}
                  >
                    <Cloud size={15} />
                    <span>{isTr ? 'Google ile Devam Et' : 'Continue with Google'}</span>
                  </button>
                  <div className="account-divider">
                    <span>{isTr ? 'veya e-posta ile' : 'or with email'}</span>
                  </div>
                </>
              )}

              <form className="account-form" onSubmit={handleSubmit} noValidate>
                {mode === 'signup' && (
                  <label className="account-field">
                    <span>{isTr ? 'Kullanıcı Adı' : 'Username'}</span>
                    <div className="account-username-wrap">
                      <span className="account-at">@</span>
                      <input
                        id="input-account-username"
                        type="text"
                        autoComplete="username"
                        placeholder={isTr ? 'ekrem_2027' : 'alex_2027'}
                        value={username}
                        maxLength={24}
                        onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                      />
                    </div>
                    {(() => {
                      if (!username) return null;
                      const check = validateUsername(username);
                      if (!check.ok) {
                        const code =
                          check.reason === 'too_short'
                            ? 'USERNAME_TOO_SHORT'
                            : check.reason === 'too_long'
                              ? 'USERNAME_TOO_LONG'
                              : check.reason === 'reserved'
                                ? 'USERNAME_RESERVED'
                                : 'USERNAME_INVALID_CHARS';
                        return <small className="account-hint err">{formatUsernameError(code)}</small>;
                      }
                      if (usernameAvail === 'available') {
                        return (
                          <small className="account-hint ok">
                            {isTr ? 'Kullanıcı adı müsait' : 'Username is available'}
                          </small>
                        );
                      }
                      if (usernameAvail === 'taken') {
                        return (
                          <small className="account-hint err">
                            {isTr ? 'Bu kullanıcı adı alınmış' : 'Username is already taken'}
                          </small>
                        );
                      }
                      return null;
                    })()}
                  </label>
                )}

                <label className="account-field">
                  <span>{isTr ? 'E-posta' : 'Email'}</span>
                  <input
                    id="input-account-email"
                    type="email"
                    autoComplete="email"
                    placeholder="sen@ornek.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>

                <label className="account-field">
                  <span>{isTr ? 'Şifre' : 'Password'}</span>
                  <input
                    id="input-account-password"
                    type="password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>

                {errorMsg && (
                  <p className="account-alert err" role="alert">
                    {errorMsg}
                  </p>
                )}
                {infoMsg && (
                  <p className="account-alert ok" role="status">
                    {infoMsg}
                  </p>
                )}

                <button
                  id="btn-account-submit"
                  type="submit"
                  className="btn-primary account-submit-btn"
                  disabled={busy}
                >
                  {busy ? <Loader2 size={15} className="spin" /> : <User size={15} />}
                  <span>
                    {mode === 'signup'
                      ? isTr
                        ? 'Hesap Oluştur ve Panomu Yedekle'
                        : 'Create Account & Back Up Board'
                      : isTr
                        ? 'Giriş Yap ve Eşitle'
                        : 'Sign In & Sync'}
                  </span>
                </button>
              </form>

              <div className="account-privacy-foot" id="account-legal-foot">
                <ShieldCheck size={14} />
                <span>
                  {isTr ? (
                    <>
                      Bulut Hesabı sınırlı bir önizlemedir; veriler Supabase üzerinde AB bölgesinde saklanır ve mühürlü mektuplar şifreli kalır.{' '}
                      {mode === 'signup' && 'Hesap oluşturarak '}
                      {mode === 'signup' && (
                        <a href="./terms.html#tr" target="_blank" rel="noopener noreferrer" className="account-link-btn">
                          Kullanım Koşulları
                        </a>
                      )}
                      {mode === 'signup' && '’nı kabul etmiş olursun. Verilerinin nasıl işlendiği '}
                      <a href="./privacy.html#tr" target="_blank" rel="noopener noreferrer" className="account-link-btn">
                        Gizlilik Politikası
                      </a>
                      {mode === 'signup' ? '’nda anlatılır.' : ''}
                    </>
                  ) : (
                    <>
                      Cloud Account is a limited preview; data is stored with Supabase in an EU region and sealed letters stay encrypted.{' '}
                      {mode === 'signup' && 'By creating an account you agree to the '}
                      {mode === 'signup' && (
                        <a href="./terms.html" target="_blank" rel="noopener noreferrer" className="account-link-btn">
                          Terms of Use
                        </a>
                      )}
                      {mode === 'signup' && '. How your data is handled is explained in the '}
                      <a href="./privacy.html" target="_blank" rel="noopener noreferrer" className="account-link-btn">
                        Privacy Policy
                      </a>
                      {mode === 'signup' ? '.' : ''}
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                className="account-guest-btn"
                onClick={onClose}
              >
                {isTr ? 'Üyeliksiz Devam Et' : 'Continue Without Account'}
              </button>
            </>
          ) : (
            <div className="account-profile-panel">
              <div className="account-status-card">
                <div className="account-status-row">
                  <span className={`account-sync-pill is-${syncState}`}>
                    {syncState === 'syncing' ? (
                      <Loader2 size={13} className="spin" />
                    ) : syncState === 'offline' ? (
                      <CloudOff size={13} />
                    ) : (
                      <Check size={13} />
                    )}
                    <span>{syncBadgeLabel}</span>
                  </span>
                  <span className="account-board-count">
                    {isTr ? `${boardCount} pano` : `${boardCount} board${boardCount === 1 ? '' : 's'}`}
                  </span>
                </div>
                <p className="account-meta-line">
                  {user.email}
                  {lastSyncedAt
                    ? ` · ${isTr ? 'Son eşitleme' : 'Last sync'}: ${new Date(lastSyncedAt).toLocaleTimeString(
                        isTr ? 'tr-TR' : 'en-US',
                        { hour: '2-digit', minute: '2-digit' }
                      )}`
                    : ''}
                </p>

                {editingHandle ? (
                  <div className="account-handle-edit">
                    <div className="account-username-wrap">
                      <span className="account-at">@</span>
                      <input
                        type="text"
                        value={handleDraft}
                        maxLength={24}
                        onChange={(e) => setHandleDraft(normalizeUsername(e.target.value))}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={busy}
                      onClick={handleSaveUsername}
                    >
                      {isTr ? 'Kaydet' : 'Save'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setEditingHandle(false);
                        setHandleDraft(user.username);
                      }}
                    >
                      {isTr ? 'Vazgeç' : 'Cancel'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="account-link-btn"
                    onClick={() => setEditingHandle(true)}
                  >
                    {isTr ? 'Kullanıcı adını değiştir' : 'Change username'}
                  </button>
                )}
              </div>

              {errorMsg && (
                <p className="account-alert err" role="alert">
                  {errorMsg}
                </p>
              )}
              {infoMsg && (
                <p className="account-alert ok" role="status">
                  {infoMsg}
                </p>
              )}

              <div className="account-actions-row">
                <button
                  id="btn-account-sync-now"
                  type="button"
                  className="btn-secondary"
                  disabled={busy || syncState === 'syncing'}
                  onClick={() => void onSyncNow()}
                >
                  <RefreshCw size={14} />
                  <span>{isTr ? 'Şimdi Eşitle' : 'Sync Now'}</span>
                </button>
                <button
                  id="btn-account-signout"
                  type="button"
                  className="btn-secondary"
                  disabled={busy}
                  onClick={handleSignOut}
                >
                  <LogOut size={14} />
                  <span>{isTr ? 'Çıkış Yap' : 'Sign Out'}</span>
                </button>
              </div>

              <div className="account-danger-box">
                {!confirmDelete ? (
                  <button
                    id="btn-account-delete-request"
                    type="button"
                    className="btn-ghost-danger"
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} />
                    <span>
                      {isTr
                        ? 'Hesabımı ve Bulut Verilerimi Sil'
                        : 'Delete My Account & Cloud Data'}
                    </span>
                  </button>
                ) : (
                  <div className="account-danger-confirm">
                    <p>
                      {isTr
                        ? 'Bulut hesabın, buluttaki panoların ve yüklediğin fotoğraflar kalıcı olarak silinir. Bu cihazda kayıtlı panolar silinmez. Emin misin?'
                        : 'Your cloud account, cloud boards and uploaded photos will be permanently erased. Boards saved on this device are not deleted. Continue?'}
                    </p>
                    <div className="account-actions-row">
                      <button
                        id="btn-account-delete-confirm"
                        type="button"
                        className="btn-ghost-danger confirm-danger"
                        disabled={busy}
                        onClick={handleDeleteAccount}
                      >
                        <Trash2 size={14} />
                        <span>{isTr ? 'Kalıcı Olarak Sil' : 'Delete Permanently'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setConfirmDelete(false)}
                      >
                        {isTr ? 'Vazgeç' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
