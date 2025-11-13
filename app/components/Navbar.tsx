"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useAccount } from "wagmi";
import dynamic from "next/dynamic";

// Dynamically import ConnectWallet
const DynamicConnectWallet = dynamic(async () => {
  try {
    await new Promise(resolve => setTimeout(resolve, 100));
    const mod = await import("@coinbase/onchainkit/wallet");
    return mod.ConnectWallet;
  } catch (e) {
    console.error("Failed to load ConnectWallet:", e);
    return function NoConnect() {
      return (
        <button 
          onClick={() => window.location.reload()}
          style={{ 
            padding: '0.75rem 1.5rem',
            background: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
            color: '#fff',
            border: 'none',
            borderRadius: '10px',
            fontWeight: 700,
            fontSize: '0.875rem',
            cursor: 'pointer',
            boxShadow: '0 4px 15px rgba(245, 87, 108, 0.4)'
          }}
        >
          Connect Wallet (Retry)
        </button>
      );
    };
  }
}, { 
  ssr: false,
  loading: () => (
    <button 
      style={{ 
        padding: '0.75rem 1.5rem',
        background: 'rgba(255, 255, 255, 0.2)',
        color: '#fff',
        border: 'none',
        borderRadius: '10px',
        fontWeight: 700,
        fontSize: '0.875rem',
        cursor: 'not-allowed',
        opacity: 0.7
      }}
      disabled
    >
      Loading...
    </button>
  )
});

function HeaderPoints({ address }: { address?: string }) {
  const [points, setPoints] = React.useState<number | null>(null);

  const refreshPoints = React.useCallback(async () => {
    if (!address) { setPoints(null); return; }
    try {
      const r = await fetch(`/api/points?user=${address}`);
      const j = await r.json().catch(() => ({}));
      setPoints(typeof j?.points === 'number' ? j.points : Number(j?.points) || 0);
    } catch (err) {
      console.error("Failed to fetch points:", err);
    }
  }, [address]);

  React.useEffect(() => {
    refreshPoints();
  }, [refreshPoints]);

  React.useEffect(() => {
    const handlePointsUpdate = (event: CustomEvent) => {
      if (event.detail?.address?.toLowerCase() === address?.toLowerCase()) {
        refreshPoints();
      }
    };
    window.addEventListener('points-updated', handlePointsUpdate as EventListener);
    return () => {
      window.removeEventListener('points-updated', handlePointsUpdate as EventListener);
    };
  }, [address, refreshPoints]);

  if (!address) return null;
  return (
    <div style={{
      padding: '0.35rem 0.6rem',
      background: 'rgba(99, 102, 241, 0.15)',
      border: '1px solid rgba(99, 102, 241, 0.3)',
      borderRadius: '8px',
      color: '#fff',
      fontSize: '0.8rem'
    }}>
      Points: <strong>{points ?? 0}</strong>
    </div>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { address } = useAccount();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [points, setPoints] = useState<number | null>(null);

  // Determine active tab/page
  const isHomePage = pathname === '/';
  const isPointsPage = pathname === '/points';
  const isGlobePage = pathname === '/globe';
  const isBaseDailyPage = pathname === '/base-daily';
  const currentTab = isHomePage ? (searchParams.get('tab') || 'home') : null;
  const showFAQ = isHomePage && searchParams.get('tab') === 'faq';

  // Fetch points
  useEffect(() => {
    if (!address) {
      setPoints(null);
      return;
    }
    async function fetchPoints() {
      try {
        const r = await fetch(`/api/points?user=${address}`);
        const j = await r.json().catch(() => ({}));
        setPoints(typeof j?.points === 'number' ? j.points : Number(j?.points) || 0);
      } catch (err) {
        console.error("Failed to fetch points:", err);
      }
    }
    fetchPoints();
    const handlePointsUpdate = (event: CustomEvent) => {
      if (event.detail?.address?.toLowerCase() === address?.toLowerCase()) {
        fetchPoints();
      }
    };
    window.addEventListener('points-updated', handlePointsUpdate as EventListener);
    return () => {
      window.removeEventListener('points-updated', handlePointsUpdate as EventListener);
    };
  }, [address]);

  // Navigation handlers
  const handleNavClick = (tab: string) => {
    setMobileMenuOpen(false);
    if (isHomePage) {
      if (tab === 'faq') {
        router.push('/?tab=faq');
      } else {
        router.push(`/?tab=${tab}`);
      }
    } else {
      router.push(`/?tab=${tab}`);
    }
  };

  const handleFAQClick = () => {
    setMobileMenuOpen(false);
    router.push('/?tab=faq');
  };

  const handleBaseDailyClick = () => {
    setMobileMenuOpen(false);
    router.push('/base-daily');
  };

  return (
    <>
      <style>{`
        /* Style ConnectWallet to match navbar design */
        .wallet-connect-wrapper :global(button),
        .wallet-connect-wrapper :global([role="button"]),
        .wallet-section :global(button),
        .wallet-section :global([role="button"]),
        .mobile-menu-wallet :global(button),
        .mobile-menu-wallet :global([role="button"]) {
          background: rgba(99, 102, 241, 0.2) !important;
          border: 1px solid rgba(99, 102, 241, 0.4) !important;
          color: #00ff00 !important;
          padding: 0.5rem 1rem !important;
          border-radius: 8px !important;
          font-size: 0.875rem !important;
          font-weight: 600 !important;
          text-transform: uppercase !important;
          letter-spacing: 0.5px !important;
          transition: all 0.2s !important;
          white-space: nowrap !important;
          min-height: auto !important;
          height: auto !important;
          font-family: "Georgia", "Times New Roman", "Times", serif !important;
          cursor: pointer !important;
          display: inline-flex !important;
          align-items: center !important;
          gap: 0.5rem !important;
          max-width: fit-content !important;
          width: auto !important;
          min-width: auto !important;
        }
        /* Make wallet address text more compact */
        .wallet-connect-wrapper {
          max-width: fit-content !important;
          width: auto !important;
        }
        .wallet-connect-wrapper :global(span),
        .wallet-connect-wrapper :global(div) {
          max-width: 100px !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }
        /* Ensure the button itself is compact */
        .wallet-connect-wrapper :global(button > *),
        .wallet-connect-wrapper :global([role="button"] > *) {
          max-width: 100px !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
        }
        .wallet-connect-wrapper :global(button:hover),
        .wallet-connect-wrapper :global([role="button"]:hover),
        .wallet-section :global(button:hover),
        .wallet-section :global([role="button"]:hover),
        .mobile-menu-wallet :global(button:hover),
        .mobile-menu-wallet :global([role="button"]:hover) {
          background: rgba(99, 102, 241, 0.3) !important;
          border-color: rgba(99, 102, 241, 0.5) !important;
          color: #00ff00 !important;
          transform: translateY(-1px) !important;
        }
        .wallet-connect-wrapper :global(button:active),
        .wallet-connect-wrapper :global([role="button"]:active),
        .wallet-section :global(button:active),
        .wallet-section :global([role="button"]:active),
        .mobile-menu-wallet :global(button:active),
        .mobile-menu-wallet :global([role="button"]:active) {
          background: rgba(99, 102, 241, 0.4) !important;
          transform: translateY(0) !important;
        }
        /* Style wallet address text and content */
        .wallet-connect-wrapper :global(span),
        .wallet-connect-wrapper :global(div),
        .wallet-section :global(span),
        .wallet-section :global(div),
        .mobile-menu-wallet :global(span),
        .mobile-menu-wallet :global(div) {
          font-family: "Georgia", "Times New Roman", "Times", serif !important;
        }
        /* Ensure wallet address is properly formatted */
        .wallet-connect-wrapper :global([data-testid*="address"]),
        .wallet-connect-wrapper :global([class*="address"]) {
          font-size: 0.875rem !important;
          font-weight: 600 !important;
          letter-spacing: 0.5px !important;
        }
        @media (max-width: 640px) {
          .main-header {
            padding: 0.75rem 1rem !important;
          }
          .main-header .logo {
            font-size: 1rem !important;
          }
          .main-header .logo-icon {
            font-size: 1.25rem !important;
          }
          .main-header .logo-text {
            font-size: 1rem !important;
          }
          .main-header .desktop-nav {
            display: none !important;
          }
          .main-header .mobile-menu-btn {
            display: flex !important;
          }
          .main-header .wallet-section {
            display: none !important;
          }
          .mobile-menu {
            display: flex !important;
          }
          .mobile-menu-item {
            padding: 0.875rem 1rem !important;
            min-height: 44px !important;
            font-size: 0.9rem !important;
          }
          .mobile-menu-wallet {
            border-top: 2px solid rgba(255, 255, 255, 0.1) !important;
            margin-top: 0.5rem !important;
            padding-top: 0.75rem !important;
          }
          .mobile-menu-wallet > * {
            margin-bottom: 0.5rem !important;
          }
        }
        .main-header .mobile-menu-btn {
          display: none;
          align-items: center;
          justify-content: center;
          width: 40px;
          height: 40px;
          background: rgba(99, 102, 241, 0.2);
          border: 1px solid rgba(99, 102, 241, 0.4);
          border-radius: 8px;
          color: #fff;
          cursor: pointer;
          font-size: 1.25rem;
        }
        .mobile-menu {
          display: none;
          flex-direction: column;
          position: absolute;
          top: 100%;
          left: 0;
          right: 0;
          background: rgba(10, 14, 39, 0.98);
          backdrop-filter: blur(20px);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
          z-index: 99;
        }
        /* Ensure wallet modals appear above the mobile menu - target all possible modal containers */
        :global([data-onchainkit-modal]),
        :global([data-onchainkit-dialog]),
        :global([role="dialog"]),
        :global(.onchainkit-modal),
        :global(.onchainkit-dialog),
        :global([data-radix-portal]),
        :global([data-radix-dialog-portal]),
        :global(div[role="dialog"]),
        :global([id*="radix"]),
        :global([id*="onchainkit"]) {
          z-index: 10000 !important;
        }
        :global([data-onchainkit-modal] [role="dialog"]),
        :global([data-onchainkit-dialog] [role="dialog"]),
        :global([data-radix-portal] [role="dialog"]),
        :global([data-radix-dialog-portal] [role="dialog"]) {
          z-index: 10001 !important;
        }
        /* Target overlay/backdrop elements */
        :global([data-radix-dialog-overlay]),
        :global([data-onchainkit-overlay]),
        :global([role="dialog"]::before),
        :global([role="dialog"]::after) {
          z-index: 9999 !important;
        }
        .mobile-menu-item {
          padding: 0.875rem 1rem;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          color: rgba(255,255,255,0.8);
          text-decoration: none;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          font-size: 0.875rem;
          transition: all 0.2s;
          display: block;
          width: 100%;
          text-align: left;
          background: transparent;
          border: none;
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
          cursor: pointer;
          font-family: inherit;
        }
        .mobile-menu-item:hover,
        .mobile-menu-item.active {
          background: rgba(99, 102, 241, 0.2);
          color: #fff;
        }
        .mobile-menu-item:last-child {
          border-bottom: none;
        }
      `}</style>
      <header className="main-header" style={{
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        padding: '1rem 1.5rem',
        background: 'rgba(10, 14, 39, 0.8)',
        backdropFilter: 'blur(20px)',
        position: 'sticky',
        top: 0,
        zIndex: 100,
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)'
      }}>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          maxWidth: '1200px',
          margin: '0 auto',
          gap: '0.5rem',
          position: 'relative'
        }}>
          <Link href="/" className="logo" style={{ display: 'flex', alignItems: 'center', gap: '0rem', flexShrink: 0, textDecoration: 'none', color: 'inherit' }}>
        
            <span className="logo-text" style={{ fontSize: '1.25rem', fontWeight: 700 }}>PROFITS</span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="desktop-nav" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center', flex: 1 }}>
            <button
              onClick={() => handleNavClick('home')}
              style={{
                background: (isHomePage && (currentTab === 'home' || !currentTab)) ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                border: (isHomePage && (currentTab === 'home' || !currentTab)) ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
                color: (isHomePage && (currentTab === 'home' || !currentTab)) ? '#fff' : 'rgba(255,255,255,0.6)',
                padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600,
                textTransform: 'uppercase', letterSpacing: '0.5px', transition: 'all 0.2s', whiteSpace: 'nowrap'
              }}
            >Home</button>
            <button
              onClick={() => handleNavClick('predictions')}
              style={{
                background: (isHomePage && currentTab === 'predictions') ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                border: (isHomePage && currentTab === 'predictions') ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
                color: (isHomePage && currentTab === 'predictions') ? '#fff' : 'rgba(255,255,255,0.6)',
                padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600,
                textTransform: 'uppercase', letterSpacing: '0.5px', transition: 'all 0.2s', whiteSpace: 'nowrap'
              }}
            >Predictions</button>
            <button
              onClick={handleBaseDailyClick}
              style={{
                background: isBaseDailyPage ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                border: isBaseDailyPage ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
                color: isBaseDailyPage ? '#fff' : 'rgba(255,255,255,0.6)',
                padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600,
                textTransform: 'uppercase', letterSpacing: '0.5px', transition: 'all 0.2s', whiteSpace: 'nowrap'
              }}
            >Base Daily</button>
            <button
              onClick={() => handleNavClick('dashboard')}
              style={{
                background: (isHomePage && currentTab === 'dashboard') ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                border: (isHomePage && currentTab === 'dashboard') ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
                color: (isHomePage && currentTab === 'dashboard') ? '#fff' : 'rgba(255,255,255,0.6)',
                padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600,
                textTransform: 'uppercase', letterSpacing: '0.5px', transition: 'all 0.2s', whiteSpace: 'nowrap'
              }}
            >Portfolio</button>
            <Link href="/globe" onClick={() => setMobileMenuOpen(false)} style={{
              textDecoration: 'none', padding: '0.5rem 1rem', borderRadius: 8,
              background: isGlobePage ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
              border: isGlobePage ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
              color: isGlobePage ? '#fff' : 'rgba(255,255,255,0.6)',
              textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: '0.875rem', fontWeight: 600,
              transition: 'all 0.2s', whiteSpace: 'nowrap'
            }}>Globe</Link>
            <Link href="/points" onClick={() => setMobileMenuOpen(false)} style={{
              textDecoration: 'none', padding: '0.5rem 1rem', borderRadius: 8,
              background: isPointsPage ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
              border: isPointsPage ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
              color: isPointsPage ? '#fff' : 'rgba(255,255,255,0.6)',
              textTransform: 'uppercase', letterSpacing: '0.5px', fontSize: '0.875rem', fontWeight: 600,
              transition: 'all 0.2s', whiteSpace: 'nowrap'
            }}>Points</Link>
            <button
              onClick={handleFAQClick}
              style={{
                background: showFAQ ? 'rgba(99, 102, 241, 0.2)' : 'transparent',
                border: showFAQ ? '1px solid rgba(99, 102, 241, 0.4)' : '1px solid transparent',
                color: showFAQ ? '#fff' : 'rgba(255,255,255,0.6)',
                padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600,
                textTransform: 'uppercase', letterSpacing: '0.5px', transition: 'all 0.2s', whiteSpace: 'nowrap'
              }}
            >FAQ</button>
          </nav>

          {/* Mobile Menu Button */}
          <button
            className="mobile-menu-btn"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? '✕' : '☰'}
          </button>

          {/* Mobile Menu */}
          {mobileMenuOpen && (
            <div className="mobile-menu">
              <button
                className={`mobile-menu-item ${(isHomePage && (currentTab === 'home' || !currentTab)) ? 'active' : ''}`}
                onClick={() => handleNavClick('home')}
              >Home</button>
              <button
                className={`mobile-menu-item ${(isHomePage && currentTab === 'predictions') ? 'active' : ''}`}
              onClick={() => handleNavClick('predictions')}
            >Predictions</button>
              <button
                className={`mobile-menu-item ${isBaseDailyPage ? 'active' : ''}`}
                onClick={handleBaseDailyClick}
              >Base Daily</button>
              <Link
                href="/globe"
                className={`mobile-menu-item ${isGlobePage ? 'active' : ''}`}
                onClick={() => setMobileMenuOpen(false)}
                style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', cursor: 'pointer', fontFamily: 'inherit' }}
              >Globe</Link>
              <button
                className={`mobile-menu-item ${(isHomePage && currentTab === 'dashboard') ? 'active' : ''}`}
                onClick={() => handleNavClick('dashboard')}
              >Portfolio</button>
              <Link
                href="/points"
                className={`mobile-menu-item ${isPointsPage ? 'active' : ''}`}
                onClick={() => setMobileMenuOpen(false)}
                style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', cursor: 'pointer', fontFamily: 'inherit' }}
              >Buy Points</Link>
              <button
                className={`mobile-menu-item ${showFAQ ? 'active' : ''}`}
                onClick={handleFAQClick}
              >FAQ</button>
              
              {/* Wallet Section in Mobile Menu */}
              <div 
                className="mobile-menu-wallet" 
                style={{ 
                  padding: '0.75rem 1rem',
                  borderTop: '2px solid rgba(255, 255, 255, 0.1)',
                  marginTop: '0.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem'
                }}
              >
                {address && (
                  <div style={{ 
                    padding: '0.75rem', 
                    background: 'rgba(255, 255, 255, 0.1)', 
                    border: '1px solid rgba(255, 255, 255, 0.2)', 
                    borderRadius: '8px', 
                    fontSize: '0.875rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: '44px'
                  }}>
                    <span style={{ color: 'rgba(255,255,255,0.8)', fontWeight: 600 }}>Points:</span>
                    <strong style={{ color: '#fff', fontSize: '1rem' }}>{points ?? 0}</strong>
                  </div>
                )}
                <div className="wallet-connect-wrapper" style={{ width: '100%' }}>
                  <DynamicConnectWallet />
                </div>
              </div>
            </div>
          )}

          <div className="wallet-section" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
            {address && <HeaderPoints address={address || undefined} />}
            <div className="wallet-connect-wrapper" style={{ display: 'flex', alignItems: 'center', maxWidth: 'fit-content' }}>
              <DynamicConnectWallet />
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
