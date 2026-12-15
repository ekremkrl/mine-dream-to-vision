import React from 'react';
import { isChunkLoadError } from '../utils/chunkRecovery';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  autoReloading: boolean;
}

const CHUNK_RELOAD_KEY = 'mine_chunk_reload_at';

function canAutoReloadChunk(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    const now = Date.now();
    return !Number.isFinite(lastReload) || now - lastReload > 20_000;
  } catch {
    return false;
  }
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', autoReloading: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const autoReloading = isChunkLoadError(error) && canAutoReloadChunk();
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
      autoReloading,
    };
  }

  componentDidCatch(error: Error): void {
    // Auto-recover silently once if a fresh deployment invalidated an older lazy JS chunk hash
    if (isChunkLoadError(error) && typeof window !== 'undefined' && canAutoReloadChunk()) {
      try {
        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
        window.sessionStorage.setItem('mine_restore_tab_once_v1', '1');
        window.location.reload();
      } catch {
        // Fallback to manual reload UI if sessionStorage is unavailable
      }
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isTr = (document.documentElement.lang || navigator.language || 'tr')
        .toLowerCase()
        .startsWith('tr');

      if (this.state.autoReloading) {
        return (
          <div
            role="status"
            aria-live="polite"
            style={{
              minHeight: '100dvh',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              background: '#FAF9F6',
              color: '#18181B',
              fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
            }}
          >
            <div
              style={{
                padding: '14px 22px',
                borderRadius: 999,
                background: '#FFFFFF',
                border: '1px solid #E5E1D8',
                boxShadow: '0 8px 24px rgba(24, 22, 18, 0.06)',
                fontSize: 13.5,
                color: '#57534E',
              }}
            >
              {isTr ? 'Stüdyo güncelleniyor…' : 'Updating studio…'}
            </div>
          </div>
        );
      }

      return (
        <div
          role="alert"
          style={{
            minHeight: '100dvh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#FAF9F6',
            color: '#18181B',
            fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: 440,
              width: '100%',
              background: '#FFFFFF',
              border: '1px solid #E5E1D8',
              borderRadius: 18,
              padding: '28px 24px',
              boxShadow: '0 12px 32px rgba(24, 22, 18, 0.08)',
              textAlign: 'center',
            }}
          >
            <h1
              style={{
                fontFamily: '"Instrument Serif", Georgia, serif',
                fontSize: 30,
                fontWeight: 400,
                margin: '0 0 10px',
              }}
            >
              {isTr ? 'Beklenmedik bir hata oluştu' : 'Something went unexpectedly wrong'}
            </h1>
            <p style={{ fontSize: 13.5, lineHeight: 1.55, color: '#64615A', margin: '0 0 20px' }}>
              {isTr
                ? 'Panon tarayıcında güvenle saklı. Sayfayı yenileyerek kaldığın yerden devam edebilirsin.'
                : 'Your board remains safely stored locally. Reload the page to pick up right where you left off.'}
            </p>
            {this.state.errorMessage && (
              <p
                style={{
                  fontSize: 11.5,
                  color: '#8E8A82',
                  background: '#F5F2EB',
                  borderRadius: 8,
                  padding: '8px 10px',
                  margin: '0 0 18px',
                  wordBreak: 'break-word',
                }}
              >
                {this.state.errorMessage}
              </p>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                height: 40,
                padding: '0 20px',
                borderRadius: 999,
                background: '#18181B',
                color: '#FAF9F6',
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
              }}
            >
              {isTr ? 'Sayfayı Yenile' : 'Reload Studio'}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
