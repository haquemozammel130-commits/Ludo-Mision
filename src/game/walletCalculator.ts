import {
  WALLET_LIMITS,
  type UsdtNetwork,
  type WalletConfig,
} from '../types/ludo';

export interface UsdtNetworkSpec {
  id: UsdtNetwork;
  name: string;
  shortLabel: string;
  chainSubtitle: string;
  addressExample: string;
  confirmationNote: string;
}

export const USDT_NETWORKS: Record<UsdtNetwork, UsdtNetworkSpec> = {
  BEP20: {
    id: 'BEP20',
    name: 'USDT (BEP20)',
    shortLabel: 'BEP20',
    chainSubtitle: 'BNB Smart Chain (BSC)',
    addressExample: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    confirmationNote: 'দ্রুত ও কম ফি · অ্যাড্রেস 0x দিয়ে শুরু (৪২ অক্ষর)',
  },
  TRC20: {
    id: 'TRC20',
    name: 'USDT (TRC-20)',
    shortLabel: 'TRC-20',
    chainSubtitle: 'TRON Network',
    addressExample: 'TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL',
    confirmationNote: 'সবচেয়ে জনপ্রিয় নেটওয়ার্ক · অ্যাড্রেস T দিয়ে শুরু (৩৪ অক্ষর)',
  },
  ERC20: {
    id: 'ERC20',
    name: 'USDT (ERC20)',
    shortLabel: 'ERC20',
    chainSubtitle: 'Ethereum Mainnet',
    addressExample: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    confirmationNote: 'ইথেরিয়াম নেটওয়ার্ক · অ্যাড্রেস 0x দিয়ে শুরু (৪২ অক্ষর)',
  },
};

export const DEFAULT_WALLET_CONFIG: WalletConfig = {
  bep20Address: '',
  trc20Address: '',
  erc20Address: '',
  coinsPerUsd: WALLET_LIMITS.DEFAULT_COINS_PER_USD,
  minDepositCents: WALLET_LIMITS.MIN_DEPOSIT_CENTS,
  minWithdrawCents: WALLET_LIMITS.MIN_WITHDRAW_CENTS,
  withdrawFeeCents: 0,
  referralSignupBonusCoins: 25,
  referralCommissionPercent: 10,
};

const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const TRON_ADDRESS_REGEX = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const TX_REF_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

export function getDepositAddressForNetwork(
  config: WalletConfig,
  network: UsdtNetwork,
): string {
  if (network === 'BEP20') return config.bep20Address.trim();
  if (network === 'TRC20') return config.trc20Address.trim();
  return config.erc20Address.trim();
}

export function validateUsdtAddress(network: UsdtNetwork, rawAddress: string): string | null {
  const addr = rawAddress.trim();
  if (!addr) {
    return `${USDT_NETWORKS[network].name} ওয়ালেট অ্যাড্রেস দিন।`;
  }
  if (network === 'BEP20' || network === 'ERC20') {
    if (!EVM_ADDRESS_REGEX.test(addr)) {
      return `${network} অ্যাড্রেস অবশ্যই 0x দিয়ে শুরু এবং ৪২ অক্ষরের বৈধ হেক্স হতে হবে।`;
    }
    return null;
  }
  if (!TRON_ADDRESS_REGEX.test(addr)) {
    return 'TRC-20 অ্যাড্রেস অবশ্যই T দিয়ে শুরু এবং ৩৪ অক্ষরের বৈধ TRON অ্যাড্রেস হতে হবে।';
  }
  return null;
}

export function validateTxHash(rawHash: string): string | null {
  const clean = rawHash.trim();
  if (!clean) {
    return 'ট্রানজেকশন আইডি (TxID / TxHash) দিন।';
  }
  if (!TX_REF_REGEX.test(clean)) {
    return 'সঠিক TxID / TxHash দিন (৮ থেকে ১২৮ অক্ষরের মধ্যে)।';
  }
  return null;
}

export function parseUsdInputToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  const cents = Math.round(parsed * 100);
  if (cents <= 0 || cents > WALLET_LIMITS.MAX_USD_CENTS) return null;
  return cents;
}

export function formatUsdCents(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  return (safe / 100).toFixed(2);
}

export function formatUsdDisplay(cents: number): string {
  return `$${formatUsdCents(cents)}`;
}

export function calculateCoinsFromUsdCents(usdCents: number, coinsPerUsd: number): number {
  if (usdCents <= 0 || coinsPerUsd <= 0) return 0;
  return Math.floor((usdCents * coinsPerUsd) / 100);
}

export function validateDepositRequest(
  network: UsdtNetwork,
  amountRaw: string,
  txHashRaw: string,
  config: WalletConfig,
): { error: string | null; amountCents: number; txHash: string } {
  const receiver = getDepositAddressForNetwork(config, network);
  if (!receiver) {
    return {
      error: `অ্যাডমিন এখনো ${USDT_NETWORKS[network].name} রিসিভিং অ্যাড্রেস সেট করেননি।`,
      amountCents: 0,
      txHash: '',
    };
  }
  const amountCents = parseUsdInputToCents(amountRaw);
  if (amountCents === null) {
    return {
      error: 'সঠিক ডিপোজিট পরিমাণ ($) লিখুন (যেমন: 5 বা 10.50)।',
      amountCents: 0,
      txHash: '',
    };
  }
  if (amountCents < config.minDepositCents) {
    return {
      error: `সর্বনিম্ন ডিপোজিট পরিমাণ ${formatUsdDisplay(config.minDepositCents)} USDT।`,
      amountCents: 0,
      txHash: '',
    };
  }
  if (amountCents > WALLET_LIMITS.MAX_DEPOSIT_CENTS) {
    return {
      error: `সর্বোচ্চ ডিপোজিট সীমা ${formatUsdDisplay(WALLET_LIMITS.MAX_DEPOSIT_CENTS)} USDT।`,
      amountCents: 0,
      txHash: '',
    };
  }
  const txErr = validateTxHash(txHashRaw);
  if (txErr) {
    return { error: txErr, amountCents: 0, txHash: '' };
  }
  return { error: null, amountCents, txHash: txHashRaw.trim() };
}

export function validateWithdrawalRequest(
  network: UsdtNetwork,
  amountRaw: string,
  destinationAddressRaw: string,
  availableUsdCents: number,
  config: WalletConfig,
): { error: string | null; amountCents: number; totalDebitCents: number; address: string } {
  const addrErr = validateUsdtAddress(network, destinationAddressRaw);
  if (addrErr) {
    return { error: addrErr, amountCents: 0, totalDebitCents: 0, address: '' };
  }
  const amountCents = parseUsdInputToCents(amountRaw);
  if (amountCents === null) {
    return {
      error: 'সঠিক উত্তোলনের পরিমাণ ($) লিখুন।',
      amountCents: 0,
      totalDebitCents: 0,
      address: '',
    };
  }
  if (amountCents < config.minWithdrawCents) {
    return {
      error: `সর্বনিম্ন উত্তোলন ${formatUsdDisplay(config.minWithdrawCents)} USDT।`,
      amountCents: 0,
      totalDebitCents: 0,
      address: '',
    };
  }
  const totalDebitCents = amountCents + Math.max(0, config.withdrawFeeCents);
  if (availableUsdCents < totalDebitCents) {
    return {
      error: `অপর্যাপ্ত ডলার ব্যালেন্স। প্রয়োজন ${formatUsdDisplay(totalDebitCents)} (ফি সহ), আছে ${formatUsdDisplay(availableUsdCents)}।`,
      amountCents: 0,
      totalDebitCents: 0,
      address: '',
    };
  }
  return {
    error: null,
    amountCents,
    totalDebitCents,
    address: destinationAddressRaw.trim(),
  };
}

export function validateUsdToCoinTransfer(
  amountRaw: string,
  availableUsdCents: number,
  coinsPerUsd: number,
): { error: string | null; spentCents: number; coinsAdded: number } {
  const spentCents = parseUsdInputToCents(amountRaw);
  if (spentCents === null) {
    return {
      error: 'রূপান্তর করার জন্য সঠিক ডলার পরিমাণ লিখুন (যেমন: 1 বা 2.50)।',
      spentCents: 0,
      coinsAdded: 0,
    };
  }
  if (spentCents > availableUsdCents) {
    return {
      error: `আপনার ডলার ব্যালেন্স (${formatUsdDisplay(availableUsdCents)}) পর্যাপ্ত নয়। প্রথমে USDT ডিপোজিট করুন।`,
      spentCents: 0,
      coinsAdded: 0,
    };
  }
  const coinsAdded = calculateCoinsFromUsdCents(spentCents, coinsPerUsd);
  if (coinsAdded < 1) {
    return {
      error: 'কমপক্ষে ১টি কয়েন পাওয়ার মতো ডলার পরিমাণ দিন।',
      spentCents: 0,
      coinsAdded: 0,
    };
  }
  return { error: null, spentCents, coinsAdded };
}

export function validateWalletConfigDraft(draft: WalletConfig): string | null {
  if (draft.bep20Address.trim()) {
    const err = validateUsdtAddress('BEP20', draft.bep20Address);
    if (err) return err;
  }
  if (draft.trc20Address.trim()) {
    const err = validateUsdtAddress('TRC20', draft.trc20Address);
    if (err) return err;
  }
  if (draft.erc20Address.trim()) {
    const err = validateUsdtAddress('ERC20', draft.erc20Address);
    if (err) return err;
  }
  if (
    !Number.isInteger(draft.coinsPerUsd) ||
    draft.coinsPerUsd < WALLET_LIMITS.MIN_COINS_PER_USD ||
    draft.coinsPerUsd > WALLET_LIMITS.MAX_COINS_PER_USD
  ) {
    return '১ ডলারে কয়েন রেট ১ থেকে ১০,০০০-এর মধ্যে পূর্ণসংখ্যা হতে হবে।';
  }
  if (!Number.isInteger(draft.minDepositCents) || draft.minDepositCents < 100) {
    return 'সর্বনিম্ন ডিপোজিট কমপক্ষে $1.00 হতে হবে।';
  }
  if (!Number.isInteger(draft.minWithdrawCents) || draft.minWithdrawCents < 100) {
    return 'সর্বনিম্ন উত্তোলন কমপক্ষে $1.00 হতে হবে।';
  }
  if (!Number.isInteger(draft.withdrawFeeCents) || draft.withdrawFeeCents < 0 || draft.withdrawFeeCents > 10000) {
    return 'উত্তোলন ফি $0.00 থেকে $100.00-এর মধ্যে হতে হবে।';
  }
  if (
    draft.referralSignupBonusCoins !== undefined &&
    (!Number.isInteger(draft.referralSignupBonusCoins) ||
      draft.referralSignupBonusCoins < 0 ||
      draft.referralSignupBonusCoins > 5000)
  ) {
    return 'রেফারেল বোনাস ০ থেকে ৫,০০০ কয়েনের মধ্যে হতে হবে।';
  }
  if (
    draft.referralCommissionPercent !== undefined &&
    (!Number.isInteger(draft.referralCommissionPercent) ||
      draft.referralCommissionPercent < 1 ||
      draft.referralCommissionPercent > 50)
  ) {
    return 'রেফারেল কমিশন ১% থেকে ৫০%-এর মধ্যে হতে হবে।';
  }
  return null;
}
