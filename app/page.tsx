"use client";
import React, { useEffect, useState, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useAccount, useWriteContract, useWaitForTransactionReceipt, useChainId, useSwitchChain, useSignTypedData, useReadContract, useDisconnect } from "wagmi";
import { createPublicClient, http } from "viem";
import { base, baseSepolia } from "viem/chains";
import { TrendingUp, Flame, Zap, Award } from 'lucide-react';
import KalshiPredictions from './components/KalshiPredictions';
import FAQ from './components/FAQ';
import PredictionsDashboard from './components/PredictionsDashboard';
import { computeTier } from '@/lib/tier';

// Prevent static generation - this page uses client-side hooks
export const dynamic = 'force-dynamic';

// Your ERC721 ABI and tier requirements
const ERC721_MINT_ABI = [
  {
    inputs: [{ internalType: 'address', name: 'owner', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function'
  },
  {
    inputs: [
      { internalType: 'address', name: 'to', type: 'address' },
      { internalType: 'uint256', name: 'tokenId', type: 'uint256' },
      { internalType: 'uint256', name: 'nonce', type: 'uint256' },
      { internalType: 'uint256', name: 'deadline', type: 'uint256' },
      { internalType: 'bytes', name: 'signature', type: 'bytes' }
    ],
    name: 'mintWithSig',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function'
  },
  {
    inputs: [
      { internalType: 'address', name: 'to', type: 'address' },
      { internalType: 'uint256', name: 'burnTokenId', type: 'uint256' },
      { internalType: 'uint256', name: 'newTokenId', type: 'uint256' },
      { internalType: 'uint256', name: 'nonce', type: 'uint256' },
      { internalType: 'uint256', name: 'deadline', type: 'uint256' },
      { internalType: 'bytes', name: 'signature', type: 'bytes' }
    ],
    name: 'upgradeWithSig',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function'
  },
  {
    inputs: [{ internalType: 'uint256', name: 'tokenId', type: 'uint256' }],
    name: 'ownerOf',
    outputs: [{ internalType: 'address', name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function'
  }
];


interface StatsData {
  stats: {
    tx_count: number;
    nft_count: number;
    erc20_count: number;
    unique_peers: number;
    nft_collections: number;
    erc20_usd: number;
    has_basename: boolean;
    basename?: string;
  };
  tier: number;
  animal: string;
  minted_tier?: number | null;
  minted_animal?: string | null;
  minted_token_id?: number | null;
  scores?: {
    token_swaps?: number;
    current_streak_days?: number;
    longest_streak_days?: number;
    onchain_score?: number;
  };
}

function HomeContent() {
  const searchParams = useSearchParams();
  const { address: wagmiAddress, isConnected } = useAccount();
  const [address, setAddress] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StatsData | null>(null);
  const [activeTab, setActiveTab] = useState<'home' | 'predictions' | 'dashboard' | 'faq'>("home");
  const [showFAQ, setShowFAQ] = useState<boolean>(false);
  const [minting, setMinting] = useState<boolean>(false);
  const [mintStatus, setMintStatus] = useState<string | null>(null);
  const [mintedTokenId, setMintedTokenId] = useState<number | null>(null);
  const [mintedTier, setMintedTier] = useState<number | null>(null);
  const [mintedAnimal, setMintedAnimal] = useState<string | null>(null);
  const [mintMetadataUrl, setMintMetadataUrl] = useState<string | null>(null);
  
  useDisconnect();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const { writeContract, data: hash, isPending: isMintPending } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();
  const { data: receipt, isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({ hash });
  
  const contractAddress = (process.env.NEXT_PUBLIC_NFT_CONTRACT_ADDRESS || "");

  // Check if user has an NFT
  const { data: balance, refetch: refetchBalance } = useReadContract({
    address: contractAddress as `0x${string}`,
    abi: ERC721_MINT_ABI,
    functionName: "balanceOf",
    args: address ? [address as `0x${string}`] : undefined,
    query: {
      enabled: !!address && !!contractAddress && contractAddress.length === 42,
    },
  });

  const hasBalance: boolean = typeof balance === 'bigint' ? Number(balance) > 0 : false;

  useEffect(() => {
    if (wagmiAddress && isConnected) {
      setAddress(wagmiAddress.toLowerCase());
    } else {
      setAddress(null);
    }
  }, [wagmiAddress, isConnected]);

  // Allow external navigation via /?tab=predictions|home|faq
  useEffect(() => {
    const t = (searchParams.get("tab") || "").toLowerCase();
    if (t === "predictions") { setShowFAQ(false); setActiveTab('predictions'); }
    else if (t === "home") { setShowFAQ(false); setActiveTab('home'); }
    else if (t === "dashboard") { setShowFAQ(false); setActiveTab('dashboard'); }
    else if (t === "faq") { setShowFAQ(true); setActiveTab('home'); }
  }, [searchParams]);

  const fetchStats = useCallback(async (forceRefresh = false) => {
    if (!address) return;
    setLoading(true);
    setError(null);
    
    const refreshParam = forceRefresh ? "&refresh=1" : "";
    fetch(`/api/stats?address=${address}${refreshParam}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.json();
      })
      .then((json) => {
        setData(json);
        if (json.minted_tier !== null && json.minted_tier !== undefined) {
          setMintedTier(json.minted_tier);
        }
        if (json.minted_animal) {
          setMintedAnimal(json.minted_animal);
        }
        if (json.minted_token_id !== null && json.minted_token_id !== undefined) {
          setMintedTokenId(json.minted_token_id);
        }
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setLoading(false);
      });
  }, [address]);

  useEffect(() => {
    if (!address) return;
    fetchStats(false);
  }, [address, fetchStats]);

  const handleMint = async () => {
    if (!address || !data?.stats) {
      setError("Please connect wallet and fetch stats first");
      return;
    }

    setMinting(true);
    setMintStatus("Checking network...");
    setError(null);

    const isUpgrade = hasBalance && mintedTokenId !== null;
    const burnTokenId = isUpgrade ? mintedTokenId : null;

    try {
      const expectedChainId = parseInt(process.env.NEXT_PUBLIC_CHAIN_ID || "84532", 10);
      
      if (chainId !== expectedChainId) {
        setError(`Wrong network! Please switch to Base ${expectedChainId === 84532 ? "Sepolia" : "Mainnet"}`);
        setMintStatus("Switch network required");
        setMinting(false);

        if (switchChain && (expectedChainId === 84532 || expectedChainId === 8453)) {
          try {
            await switchChain({ chainId: expectedChainId });
            setMintStatus("Switched to Base network. Please try minting again.");
            return;
          } catch (switchError) {
            console.error("Failed to switch chain:", switchError);
            setError(`Failed to switch network. Please manually switch to Base.`);
            return;
          }
        }
        return;
      }

      setMintStatus("Uploading to IPFS...");
      const uploadResponse = await fetch("/api/upload-ipfs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          stats: data.stats,
        }),
      });

      if (!uploadResponse.ok) {
        const errorData = await uploadResponse.json();
        throw new Error(errorData.message || "Failed to upload to IPFS");
      }

      const uploadData = await uploadResponse.json();
      if (uploadData.tier !== undefined) setMintedTier(uploadData.tier);
      if (uploadData.animal) setMintedAnimal(uploadData.animal);
      if (uploadData.metadataUrl) setMintMetadataUrl(uploadData.metadataUrl);

      setMintStatus(isUpgrade ? "Getting upgrade signature..." : "Getting signature...");
      const signResponse = await fetch("/api/sign-mint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          tokenId: 0,
          burnTokenId: burnTokenId ? burnTokenId.toString() : undefined,
        }),
      });

      if (!signResponse.ok) {
        const errorData = await signResponse.json();
        throw new Error(errorData.message || "Failed to get signature");
      }

      const signData = await signResponse.json();
      if (!signData.ok) {
        throw new Error(signData.error || "Failed to get signature");
      }

      setMintStatus("Please sign the message in your wallet...");
      const isUpgradeFlow = signData.action === "upgrade";
      const messageForSigning = isUpgradeFlow
        ? {
            to: signData.message.to,
            burnTokenId: BigInt(signData.message.burnTokenId),
            newTokenId: BigInt(signData.message.newTokenId),
            nonce: BigInt(signData.message.nonce),
            deadline: BigInt(signData.message.deadline),
          }
        : {
            to: signData.message.to,
            tokenId: BigInt(signData.message.tokenId),
            nonce: BigInt(signData.message.nonce),
            deadline: BigInt(signData.message.deadline),
          };

      const signature = await signTypedDataAsync({
        domain: signData.domain,
        types: signData.types,
        primaryType: signData.primaryType || (isUpgradeFlow ? "Upgrade" : "Mint"),
        message: messageForSigning,
      });

      setMintStatus(isUpgradeFlow ? "Upgrading NFT..." : "Minting NFT...");
      const toAddress = signData.to as `0x${string}`;

      if (isUpgradeFlow) {
        writeContract({
          address: contractAddress as `0x${string}`,
          abi: ERC721_MINT_ABI,
          functionName: "upgradeWithSig",
          args: [
            toAddress,
            BigInt(signData.burnTokenId),
            BigInt(signData.newTokenId),
            BigInt(signData.nonce),
            BigInt(signData.deadline),
            signature,
          ],
        });
      } else {
        writeContract({
          address: contractAddress as `0x${string}`,
          abi: ERC721_MINT_ABI,
          functionName: "mintWithSig",
          args: [
            toAddress,
            BigInt(signData.tokenId),
            BigInt(signData.nonce),
            BigInt(signData.deadline),
            signature,
          ],
        });
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(`Mint failed: ${message}`);
      setMintStatus(null);
      setMinting(false);
    }
  };

  useEffect(() => {
    if (!isConfirmed || !receipt || !contractAddress || !address) return;
    
    const currentAddress = address;
    try {
      const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
      const zeroAddress = "0x0000000000000000000000000000000000000000000000000000000000000000";
      const userAddressPadded = currentAddress.toLowerCase().slice(2).padStart(64, '0');
      const userAddressTopic = `0x${userAddressPadded}`;
      
      const allTransferEvents = receipt.logs?.filter((log) => {
        if (log.address.toLowerCase() !== contractAddress.toLowerCase()) return false;
        return log.topics?.[0]?.toLowerCase() === transferTopic.toLowerCase() &&
               log.topics?.[2]?.toLowerCase() === userAddressTopic.toLowerCase();
      });

      const mintTransferEvent = allTransferEvents?.find((log) => 
        log.topics?.[1]?.toLowerCase() === zeroAddress.toLowerCase()
      );

      if (mintTransferEvent && mintTransferEvent.topics?.[3]) {
        const tokenId = parseInt(mintTransferEvent.topics[3], 16);
        setMintedTokenId(tokenId);
        
        setTimeout(() => {
          if (mintMetadataUrl && mintedTier !== null && mintedAnimal) {
            fetch("/api/record-mint", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                address: currentAddress,
                tokenId,
                tier: mintedTier,
                animal: mintedAnimal,
                metadataUrl: mintMetadataUrl,
              }),
            }).catch(err => console.error("Failed to record mint:", err));
          }
        }, 100);
      }
    } catch (err) {
      console.error("Failed to extract token ID from receipt:", err);
    }

    setTimeout(() => {
      if (refetchBalance) refetchBalance().catch(console.error);
    }, 1000);

    setMintStatus("NFT minted successfully!");
    setMinting(false);
    setTimeout(() => setMintStatus(null), 5000);
  }, [isConfirmed, receipt, contractAddress, address, refetchBalance, mintMetadataUrl, mintedTier, mintedAnimal]);

  // Scan for token ID if balance exists but no token tracked
  useEffect(() => {
    if (hasBalance && !mintedTokenId && address && contractAddress && contractAddress.length === 42) {
      const findTokenId = async () => {
        try {
          const chainId = parseInt(process.env.NEXT_PUBLIC_CHAIN_ID || "84532", 10);
          const chain = chainId === 8453 ? base : baseSepolia;
          const publicClient = createPublicClient({
            chain,
            transport: http(),
          });

          for (let tokenId = 1; tokenId <= 1000; tokenId++) {
            try {
              const owner = await publicClient.readContract({
                address: contractAddress as `0x${string}`,
                abi: ERC721_MINT_ABI,
                functionName: 'ownerOf',
                args: [BigInt(tokenId)],
              });
              
              if (typeof owner === 'string' && owner.toLowerCase() === address.toLowerCase()) {
                setMintedTokenId(tokenId);
                return;
              }
            } catch {
              continue;
            }
          }
        } catch (err) {
          console.error("Error finding token ID:", err);
        }
      };

      findTokenId();
    }
  }, [hasBalance, balance, mintedTokenId, address, contractAddress]);

  return (
    <>
      <main style={{ 
        maxWidth: '1200px', 
        margin: '0 auto', 
        padding: '2rem 1.5rem' 
      }}>
        {showFAQ ? (
          <FAQ />
        ) : !address ? (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '60vh',
            gap: '1.5rem',
            textAlign: 'center'
          }}>
            <div style={{ 
              fontSize: '5rem',
              animation: 'float 3s ease-in-out infinite',
              filter: 'drop-shadow(0 10px 30px rgba(240, 147, 251, 0.4))'
            }}>
              🎯
            </div>
            <h1 style={{ 
              fontSize: '2.5rem', 
              fontWeight: 800, 
              margin: 0,
              textShadow: '0 2px 20px rgba(0, 0, 0, 0.3)'
            }}>
              Track, Predict, Earn
            </h1>
            <p style={{ 
              fontSize: '1.125rem', 
              color: 'rgba(255, 255, 255, 0.9)',
              maxWidth: '500px',
              lineHeight: 1.6
            }}>
              Mint your on-chain identity NFT and predict Base network events to earn XP
            </p>
          </div>
        ) : activeTab === 'home' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {loading && !data && (
              <div style={{ textAlign: 'center', padding: '3rem' }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  border: '3px solid rgba(255, 255, 255, 0.3)',
                  borderTop: '3px solid #fff',
                  borderRadius: '50%',
                  animation: 'spin 1s linear infinite',
                  margin: '0 auto 1rem'
                }} />
                <p>Loading your stats...</p>
              </div>
            )}

            {error && (
              <div style={{
                background: 'rgba(245, 87, 108, 0.2)',
                border: '1px solid rgba(245, 87, 108, 0.5)',
                borderRadius: '12px',
                padding: '1rem',
                color: '#fff'
              }}>
                Error: {error}
              </div>
            )}

            {data && (
              <>
                <style>{`
                  @media (max-width: 640px) {
                    .nft-card {
                      padding: 1.5rem !important;
                    }
                    .nft-layout {
                      grid-template-columns: 1fr !important;
                      gap: 1.5rem !important;
                    }
                    .nft-image {
                      width: 100% !important;
                      max-width: 200px !important;
                      height: auto !important;
                      aspect-ratio: 1 !important;
                      margin: 0 auto !important;
                    }
                    .nft-content {
                      text-align: center !important;
                    }
                    .nft-buttons {
                      flex-direction: column !important;
                      width: 100% !important;
                    }
                    .nft-buttons button {
                      width: 100% !important;
                      min-height: 44px !important;
                    }
                    .stats-grid {
                      grid-template-columns: repeat(2, 1fr) !important;
                      gap: 0.75rem !important;
                    }
                    .stat-card {
                      padding: 1rem !important;
                    }
                    .stat-card .stat-icon {
                      font-size: 1.5rem !important;
                    }
                    .stat-card .stat-value {
                      font-size: 1.75rem !important;
                    }
                    .stat-card .stat-label {
                      font-size: 0.75rem !important;
                    }
                  }
                `}</style>
                <div className="nft-card" style={{
                  background: 'rgba(0, 0, 0, 0.3)',
                  border: '2px solid rgba(255, 255, 255, 0.2)',
                  borderRadius: '20px',
                  padding: '2rem',
                  backdropFilter: 'blur(10px)',
                  boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)'
                }}>
                  <div className="nft-layout" style={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr',
                    gap: '2rem',
                    alignItems: 'center'
                  }}>
                    <div className="nft-image" style={{
                      width: '200px',
                      height: '200px',
                      background: 'linear-gradient(135deg, rgba(240, 147, 251, 0.3) 0%, rgba(118, 75, 162, 0.3) 100%)',
                      borderRadius: '16px',
                      border: '2px solid rgba(255, 255, 255, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '4rem',
                      boxShadow: '0 10px 40px rgba(240, 147, 251, 0.3)',
                      flexShrink: 0
                    }}>
                      {mintedTokenId !== null ? (
                        <img
                          src={`/api/image/${mintedTokenId}.png`}
                          alt="NFT"
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            borderRadius: '14px'
                          }}
                        />
                      ) : (
                        <>
                          {data.animal === 'Tiger' && '🐯'}
                          {data.animal === 'Phoenix' && '🔥'}
                          {data.animal === 'Dragon' && '🐉'}
                          {data.animal === 'Wolf' && '🐺'}
                          {data.animal === 'Serpent' && '🐍'}
                          {!['Tiger', 'Phoenix', 'Dragon', 'Wolf', 'Serpent'].includes(data.animal) && '🏆'}
                        </>
                      )}
                    </div>

                    <div className="nft-content" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div>
                        <h2 style={{ 
                          margin: '0 0 0.5rem 0', 
                          fontSize: '2rem', 
                          fontWeight: 800 
                        }}>
                          Tier {mintedTier ?? data.tier} {mintedAnimal ?? data.animal}
                        </h2>
                        <p style={{ 
                          margin: 0, 
                          color: 'rgba(255, 255, 255, 0.7)',
                          fontSize: '0.95rem'
                        }}>
                          {hasBalance ? 'Your on-chain identity badge' : 'Eligible for minting'}
                        </p>
                      </div>

                      <div className="nft-buttons" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        {(() => {
                          const currentTier = mintedTier ?? data?.tier ?? 0;
                          const newTier = data?.stats ? computeTier({
                            tx_count: data.stats.tx_count,
                            unique_peers: data.stats.unique_peers ?? 0,
                            erc20_count: data.stats.erc20_count ?? 0,
                            erc20_usd: data.stats.erc20_usd ?? 0,
                            nft_collections: data.stats.nft_collections ?? 0,
                            nft_count: data.stats.nft_count,
                            has_basename: data.stats.has_basename ?? false,
                            basename: data.stats.basename
                          }) : 0;
                          const canUpgrade = hasBalance && newTier > currentTier;
                          const canMint = !hasBalance && newTier >= 1;
                          const isDisabled = minting || isMintPending || isConfirming || (hasBalance && !canUpgrade);
                          
                          return (
                            <button
                              onClick={handleMint}
                              disabled={isDisabled}
                              style={{
                                padding: '0.75rem 1.5rem',
                                background: isDisabled 
                                  ? 'rgba(255, 255, 255, 0.1)' 
                                  : hasBalance 
                                    ? 'rgba(99, 102, 241, 0.8)' 
                                    : 'rgba(99, 102, 241, 0.8)',
                                border: isDisabled ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid rgba(99, 102, 241, 0.5)',
                                borderRadius: '10px',
                                color: '#fff',
                                fontWeight: 700,
                                cursor: isDisabled ? 'not-allowed' : 'pointer',
                                fontSize: '0.875rem',
                                opacity: isDisabled ? 0.5 : 1,
                                transition: 'all 0.2s'
                              }}
                              title={hasBalance && !canUpgrade 
                                ? `You need to qualify for a higher tier (Tier ${currentTier + 1}+) to upgrade. Current: Tier ${currentTier}, Qualify for: Tier ${newTier}`
                                : undefined}
                            >
                              {minting || isMintPending || isConfirming
                                ? (mintStatus || "Processing...")
                                : hasBalance
                                  ? canUpgrade
                                    ? `⬆️ Upgrade to Tier ${newTier}`
                                    : `⬆️ Upgrade NFT (Tier ${newTier}, need ${currentTier + 1}+)`
                                  : canMint
                                    ? "✨ Mint NFT"
                                    : "✨ Mint NFT (Requirements not met)"}
                            </button>
                          );
                        })()}

                        <button
                          onClick={() => fetchStats(true)}
                          disabled={loading}
                          style={{
                            padding: '0.75rem 1.5rem',
                            background: 'rgba(255, 255, 255, 0.1)',
                            border: '1px solid rgba(255, 255, 255, 0.3)',
                            borderRadius: '10px',
                            color: '#fff',
                            fontWeight: 600,
                            cursor: loading ? 'not-allowed' : 'pointer',
                            fontSize: '0.875rem',
                            opacity: loading ? 0.6 : 1
                          }}
                        >
                          {loading ? '⟳' : '🔄'} Refresh
                        </button>
                      </div>

                      {mintStatus && (
                        <div style={{
                          fontSize: '0.875rem',
                          color: 'rgba(255, 255, 255, 0.8)',
                          padding: '0.5rem',
                          background: 'rgba(255, 255, 255, 0.1)',
                          borderRadius: '8px'
                        }}>
                          {mintStatus}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="stats-grid" style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '1rem'
                }}>
                  {[
                    { icon: Zap, label: 'Transactions', value: data.stats.tx_count, color: '#f5576c' },
                    { icon: Award, label: 'NFTs Owned', value: data.stats.nft_count, color: '#f093fb' },
                    { icon: TrendingUp, label: 'Token Swaps', value: data.scores?.token_swaps ?? '—', color: '#a78bfa' },
                    { icon: Flame, label: 'Daily Streak', value: `${data.scores?.current_streak_days ?? 0} days`, color: '#fb923c' }
                  ].map((stat, i) => {
                    const Icon = stat.icon;
                    return (
                      <div key={i} className="stat-card" style={{
                        background: 'rgba(0, 0, 0, 0.3)',
                        border: '2px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '16px',
                        padding: '1.5rem',
                        backdropFilter: 'blur(10px)',
                        transition: 'all 0.2s',
                        cursor: 'pointer'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.borderColor = stat.color;
                        e.currentTarget.style.transform = 'translateY(-4px)';
                        e.currentTarget.style.boxShadow = `0 8px 30px ${stat.color}60`;
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.15)';
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = 'none';
                      }}>
                        <Icon className="stat-icon" size={28} color={stat.color} style={{ marginBottom: '0.75rem' }} />
                        <div className="stat-value" style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.25rem', color: '#fff' }}>
                          {stat.value}
                        </div>
                        <div className="stat-label" style={{ fontSize: '0.85rem', color: 'rgba(255, 255, 255, 0.7)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                          {stat.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : activeTab === 'predictions' ? (
          <>
            <KalshiPredictions address={address || undefined} />
          </>
        ) : activeTab === 'dashboard' ? (
          <>
            <PredictionsDashboard address={address || undefined} />
          </>
        ) : null}
      </main>
      <style>{`
        @keyframes float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-20px); }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  );
}

export default function Home() {
  return (
    <Suspense fallback={
      <div style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #0a0e27 0%, #1a1f3a 50%, #0f1419 100%)',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: '"Georgia", "Times New Roman", "Times", serif'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: '40px',
            height: '40px',
            border: '3px solid rgba(255, 255, 255, 0.3)',
            borderTop: '3px solid #fff',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            margin: '0 auto 1rem'
          }} />
          <p>Loading...</p>
        </div>
      </div>
    }>
      <HomeContent />
    </Suspense>
  );
}
