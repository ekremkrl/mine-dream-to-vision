import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

const CHUNK_RELOAD_KEY = 'mine_chunk_reload_at';

function isChunkLoadError(error: Error | null | undefined): boolean {
  const msg = String(error?.message || error?.name || '').toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('loading chunk') ||
    msg.includes('error loading dynamically imported module')
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error): void {
    // Auto-recover silently once if a fresh deployment invalidated an older lazy JS chunk hash
    if (isChunkLoadError(error) && typeof window !== 'undefined') {
      try {
        const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
        const now = Date.now();
        if (!Number.isFinite(lastReload) || now - lastReload > 20_000) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
        }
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
