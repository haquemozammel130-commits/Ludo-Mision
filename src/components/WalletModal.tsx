import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpFromLine,
  Check,
  Coins,
  Copy,
  DollarSign,
  History,
  LogIn,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  calculateCoinsFromUsdCents,
  formatUsdCents,
  formatUsdDisplay,
  getDepositAddressForNetwork,
  parseUsdInputToCents,
  USDT_NETWORKS,
} from '../game/walletCalculator';
import type {
  PlayerWallet,
  UsdtNetwork,
  WalletConfig,
  WalletTransaction,
} from '../types/ludo';

export type WalletTab = 'deposit' | 'withdraw' | 'convert' | 'history';

interface WalletModalProps {
  open: boolean;
  initialTab?: WalletTab;
  wallet: PlayerWallet;
  walletConfig: WalletConfig;
  transactions: WalletTransaction[];
  user: User | null;
  onSignInGoogle: () => Promise<void>;
  onSubmitDeposit: (network: UsdtNetwork, amount: string, txHash: string) => Promise<void>;
  onSubmitWithdrawal: (network: UsdtNetwork, amount: string, address: string) => Promise<void>;
  onTransferUsdToCoins: (amount: string) => Promise<void>;
  onClose: () => void;
}

const NETWORK_LIST: UsdtNetwork[] = ['BEP20', 'TRC20', 'ERC20'];

export const WalletModal: React.FC<WalletModalProps> = ({
  open,
  initialTab = 'deposit',
  wallet,
  walletConfig,
  transactions,
  user,
  onSignInGoogle,
  onSubmitDeposit,
  onSubmitWithdrawal,
  onTransferUsdToCoins,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<WalletTab>(initialTab);
  const [network, setNetwork] = useState<UsdtNetwork>('TRC20');
  const [depositAmount, setDepositAmount] = useState('10');
  const [txHash, setTxHash] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('10');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [convertAmount, setConvertAmount] = useState('1');
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const receivingAddress = getDepositAddressForNetwork(walletConfig, network);
  const convertCentsPreview = parseUsdInputToCents(convertAmount) ?? 0;
  const previewCoins = calculateCoinsFromUsdCents(convertCentsPreview, walletConfig.coinsPerUsd);

  const handleCopyAddress = async () => {
    if (!receivingAddress) return;
    try {
      await navigator.clipboard.writeText(receivingAddress);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onSubmitDeposit(network, depositAmount, txHash);
      setTxHash('');
      setSuccessMsg('আপনার USDT ডিপোজিট অনুরোধ জমা হয়েছে। অ্যাডমিন যাচাইয়ের পর ব্যালেন্স যুক্ত হবে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ডিপোজিট জমা দেওয়া যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onSubmitWithdrawal(network, withdrawAmount, withdrawAddress);
      setWithdrawAddress('');
      setSuccessMsg('USDT উত্তোলনের অনুরোধ সফলভাবে জমা হয়েছে।');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'উত্তোলন অনুরোধ জমা দেওয়া যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onTransferUsdToCoins(convertAmount);
      setSuccessMsg(`${previewCoins} কয়েন সফলভাবে আপনার গেম ওয়ালেটে যুক্ত হয়েছে!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ডলার থেকে কয়েন রূপান্তর করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="usdt-wallet-modal-title"
      data-testid="wallet-modal"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#2A4A3E] bg-[#13261F] p-5 sm:p-6 space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="usdt-wallet-modal-title" className="text-lg sm:text-xl font-bold text-[#F4EFE6]">
              USDT ওয়ালেট ও ডলার-টু-কয়েন
            </h2>
            <p className="text-xs text-[#9BB2A7] mt-0.5">
              BEP20 · TRC-20 · ERC20 নেটওয়ার্কে ডিপোজিট, উত্তোলন এবং কয়েন ট্রান্সফার
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#9BB2A7] hover:text-white hover:bg-[#1C382E] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Balances Strip */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-3.5">
            <div className="text-xs text-[#9BB2A7] flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-[#34D399]" />
              <span>USDT (ডলার) ব্যালেন্স</span>
            </div>
            <div
              data-testid="wallet-usd-balance"
              className="text-xl font-bold font-mono-num text-[#34D399] mt-1"
            >
              {formatUsdDisplay(wallet.usdCents)} USDT
            </div>
          </div>
          <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-3.5">
            <div className="text-xs text-[#9BB2A7] flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>গেম কয়েন ব্যালেন্স</span>
            </div>
            <div
              data-testid="wallet-coin-balance"
              className="text-xl font-bold font-mono-num text-[#D4AF37] mt-1"
            >
              {wallet.coins} কয়েন
            </div>
          </div>
        </div>

        {/* Google Sign-In Notice for Guests */}
        {!user && (
          <div className="rounded-xl bg-[#1A2E26] border border-[#2E5B49] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#D6E2DC] leading-relaxed">
              USDT ডিপোজিট, উত্তোলন এবং স্থায়ী ডলার ব্যালেন্স সংরক্ষণের জন্য আপনার Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।
            </div>
            <button
              type="button"
              onClick={() => void onSignInGoogle()}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#D4AF37] text-[#0C1814] font-bold text-xs hover:bg-[#E2C258] flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              সাইন-ইন করুন
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0C1814] border border-[#213B31]">
          {(
            [
              { id: 'deposit', label: 'ডিপোজিট', icon: ArrowDownToLine },
              { id: 'withdraw', label: 'উত্তোলন', icon: ArrowUpFromLine },
              { id: 'convert', label: '$ → কয়েন', icon: ArrowRightLeft },
              { id: 'history', label: 'ইতিহাস', icon: History },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`wallet-tab-${t.id}`}
                onClick={() => {
                  setActiveTab(t.id);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37] text-[#0C1814] font-bold'
                    : 'text-[#B7C7BE] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Network Selector shared by Deposit & Withdraw */}
        {(activeTab === 'deposit' || activeTab === 'withdraw') && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#D6E2DC]">USDT নেটওয়ার্ক নির্বাচন করুন</div>
            <div className="grid grid-cols-3 gap-2">
              {NETWORK_LIST.map((net) => {
                const spec = USDT_NETWORKS[net];
                const selected = network === net;
                return (
                  <button
                    key={net}
                    type="button"
                    data-testid={`network-btn-${net}`}
                    onClick={() => {
                      setNetwork(net);
                      setErrorMsg(null);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#1D3E31] border-[#D4AF37] text-[#F4EFE6]'
                        : 'bg-[#0C1814] border-[#213B31] text-[#9BB2A7] hover:border-[#3A6855]'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#F4EFE6]">{spec.shortLabel}</div>
                    <div className="text-[11px] text-[#9BB2A7] truncate">{spec.chainSubtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 1: Deposit */}
        {activeTab === 'deposit' && (
          <form onSubmit={handleDepositSubmit} className="space-y-4">
            <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9BB2A7]">
                  {USDT_NETWORKS[network].name} রিসিভিং অ্যাড্রেস
                </span>
                <span className="text-[#D4AF37] font-mono-num">
                  সর্বনিম্ন {formatUsdDisplay(walletConfig.minDepositCents)}
                </span>
              </div>

              {receivingAddress ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 px-3 py-2 rounded-lg bg-[#13261F] border border-[#2A4A3E] font-mono-num text-xs text-[#F4EFE6] break-all">
                    {receivingAddress}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="min-h-[38px] px-3 rounded-lg bg-[#1F3E32] border border-[#326752] text-xs font-semibold text-[#F4EFE6] hover:bg-[#295142] flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedAddr ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedAddr ? 'কপি' : 'কপি'}
                  </button>
                </div>
              ) : (
                <div className="rounded-lg bg-[#272013] border border-[#D4AF37]/40 px-3 py-2.5 text-xs text-[#FDE68A]">
                  অ্যাডমিন প্যানেল থেকে এখনো {USDT_NETWORKS[network].name} রিসিভিং অ্যাড্রেস সেট করা হয়নি।
                </div>
              )}

              <p className="text-[11px] text-[#9BB2A7]">
                উপরের ঠিকানায় {USDT_NETWORKS[network].shortLabel} নেটওয়ার্কে USDT পাঠানোর পর নিচে পরিমাণ ও TxID জমা দিন।
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="deposit-amount-input" className="block text-xs font-medium text-[#D6E2DC] mb-1">
                  ডিপোজিট পরিমাণ (USDT $)
                </label>
                <input
                  id="deposit-amount-input"
                  type="text"
                  inputMode="decimal"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder="যেমন: 10"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label htmlFor="deposit-txhash-input" className="block text-xs font-medium text-[#D6E2DC] mb-1">
                  ট্রানজেকশন আইডি (TxID / Hash)
                </label>
                <input
                  id="deposit-txhash-input"
                  type="text"
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="0x... বা TxID"
                  maxLength={128}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {['5', '10', '25', '50'].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDepositAmount(amt)}
                  className="px-3 py-1 rounded-lg bg-[#0C1814] border border-[#244236] text-xs font-mono-num text-[#D6E2DC] hover:border-[#D4AF37] cursor-pointer"
                >
                  ${amt} USDT
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={submitting || !receivingAddress}
              className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'জমা হচ্ছে...' : `${USDT_NETWORKS[network].shortLabel} ডিপোজিট জমা দিন`}
            </button>
          </form>
        )}

        {/* Tab 2: Withdraw */}
        {activeTab === 'withdraw' && (
          <form onSubmit={handleWithdrawSubmit} className="space-y-4">
            <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-3.5 text-xs text-[#B7C7BE] flex flex-wrap items-center justify-between gap-2 font-mono-num">
              <span>সর্বনিম্ন উত্তোলন: {formatUsdDisplay(walletConfig.minWithdrawCents)}</span>
              <span>নেটওয়ার্ক ফি: {formatUsdDisplay(walletConfig.withdrawFeeCents)}</span>
            </div>

            <div>
              <label htmlFor="withdraw-address-input" className="block text-xs font-medium text-[#D6E2DC] mb-1">
                আপনার {USDT_NETWORKS[network].name} ওয়ালেট অ্যাড্রেস
              </label>
              <input
                id="withdraw-address-input"
                type="text"
                value={withdrawAddress}
                onChange={(e) => setWithdrawAddress(e.target.value)}
                placeholder={USDT_NETWORKS[network].addressExample}
                maxLength={64}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
              <p className="text-[11px] text-[#9BB2A7] mt-1">
                {USDT_NETWORKS[network].confirmationNote}
              </p>
            </div>

            <div>
              <label htmlFor="withdraw-amount-input" className="block text-xs font-medium text-[#D6E2DC] mb-1">
                উত্তোলনের পরিমাণ (USDT $)
              </label>
              <input
                id="withdraw-amount-input"
                type="text"
                inputMode="decimal"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder="যেমন: 10"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'অনুরোধ পাঠানো হচ্ছে...' : `${USDT_NETWORKS[network].shortLabel} উত্তোলন অনুরোধ পাঠান`}
            </button>
          </form>
        )}

        {/* Tab 3: Dollar to Coin Transfer */}
        {activeTab === 'convert' && (
          <form onSubmit={handleConvertSubmit} className="space-y-4">
            <div className="rounded-xl bg-[#0C1814] border border-[#244236] p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-[#9BB2A7]">বর্তমান বিনিময় হার</div>
                <div className="text-sm font-bold font-mono-num text-[#F4EFE6]">
                  $1.00 USDT = {walletConfig.coinsPerUsd} গেম কয়েন
                </div>
              </div>
              <ShieldCheck className="w-6 h-6 text-[#34D399]" />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="convert-usd-input" className="text-xs font-medium text-[#D6E2DC]">
                  কত ডলার ($) কয়েনে ট্রান্সফার করবেন?
                </label>
                {wallet.usdCents > 0 && (
                  <button
                    type="button"
                    onClick={() => setConvertAmount(formatUsdCents(wallet.usdCents))}
                    className="text-xs text-[#D4AF37] hover:underline font-mono-num cursor-pointer"
                  >
                    সব ব্যবহার করুন ({formatUsdDisplay(wallet.usdCents)})
                  </button>
                )}
              </div>
              <input
                id="convert-usd-input"
                type="text"
                inputMode="decimal"
                value={convertAmount}
                onChange={(e) => setConvertAmount(e.target.value)}
                placeholder="যেমন: 1.00"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#0C1814] border border-[#2A4A3E] text-sm font-mono-num text-[#F4EFE6] focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="rounded-xl bg-[#1A352A] border border-[#2E5B49] p-4 flex items-center justify-between">
              <span className="text-xs text-[#D6E2DC]">আপনি মোট গেম কয়েন পাবেন</span>
              <span
                data-testid="convert-preview-coins"
                className="text-lg font-bold font-mono-num text-[#D4AF37]"
              >
                +{previewCoins} কয়েন
              </span>
            </div>

            {wallet.usdCents === 0 && (
              <div className="text-xs text-[#9BB2A7] flex items-center justify-between gap-2">
                <span>আপনার ডলার ব্যালেন্স $0.00। কয়েন নিতে আগে USDT ডিপোজিট করুন।</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('deposit')}
                  className="text-[#D4AF37] font-semibold hover:underline shrink-0 cursor-pointer"
                >
                  ডিপোজিটে যান
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              data-testid="convert-submit-btn"
              className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm hover:bg-[#E2C258] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'ট্রান্সফার হচ্ছে...' : 'ডলার থেকে কয়েনে ট্রান্সফার করুন'}
            </button>
          </form>
        )}

        {/* Tab 4: History */}
        {activeTab === 'history' && (
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {transactions.length === 0 ? (
              <div className="rounded-xl bg-[#0C1814] border border-[#213B31] p-6 text-center text-xs text-[#9BB2A7]">
                এখনো কোনো USDT বা ডলার-টু-কয়েন লেনদেন হয়নি।
              </div>
            ) : (
              transactions.map((tx) => {
                const statusLabel =
                  tx.status === 'approved'
                    ? 'অনুমোদিত'
                    : tx.status === 'rejected'
                    ? 'বাতিল'
                    : 'অপেক্ষমান';
                const statusColor =
                  tx.status === 'approved'
                    ? 'text-[#34D399]'
                    : tx.status === 'rejected'
                    ? 'text-[#FCA5A5]'
                    : 'text-[#FBBF24]';
                const typeLabel =
                  tx.type === 'deposit'
                    ? 'USDT ডিপোজিট'
                    : tx.type === 'withdraw'
                    ? 'USDT উত্তোলন'
                    : 'ডলার → কয়েন';
                return (
                  <div
                    key={tx.id}
                    className="rounded-xl bg-[#0C1814] border border-[#213B31] p-3.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-[#F4EFE6]">
                        {typeLabel} · {tx.network === 'INTERNAL' ? 'অভ্যন্তরীণ' : tx.network}
                      </div>
                      <div className="text-[11px] text-[#9BB2A7] font-mono-num truncate">
                        {tx.type === 'usd_to_coin'
                          ? `+${tx.coinsDelta} কয়েন যুক্ত হয়েছে`
                          : tx.walletOrTxRef}
                      </div>
                      {tx.adminNote && (
                        <div className="text-[11px] text-[#FDE68A]">নোট: {tx.adminNote}</div>
                      )}
                    </div>
                    <div className="text-right shrink-0 font-mono-num">
                      <div className="font-bold text-[#F4EFE6]">
                        {formatUsdDisplay(tx.amountUsdCents)}
                      </div>
                      <div className={`text-[11px] font-semibold ${statusColor}`}>{statusLabel}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-[#FCA5A5] bg-[#451A1A] border border-[#991B1B] rounded-xl px-3.5 py-2.5">
            {errorMsg}
          </p>
        )}
        {successMsg && (
          <p className="text-xs text-[#A7F3D0] bg-[#143326] border border-[#2D5A47] rounded-xl px-3.5 py-2.5 flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </p>
        )}
      </div>
    </div>
  );
};
