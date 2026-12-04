import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Smartphone,
  Monitor,
  Share,
  X,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  FileDown,
  RefreshCw,
} from 'lucide-react';
import {
  downloadAppLauncherFile,
  downloadDesktopShortcutFile,
} from '../utils/appDownload';

type PlatformTab = 'android' | 'ios' | 'desktop';

interface PWAInstallModalProps {
  open: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid?: boolean;
  needRefresh?: boolean;
  isCheckingUpdate?: boolean;
  onInstallClick: () => Promise<boolean>;
  onCheckForUpdate?: () => Promise<void>;
  onApplyUpdate?: () => Promise<void>;
  onClose: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  open,
  isInstallable,
  isInstalled,
  isIOS,
  isAndroid = false,
  needRefresh = false,
  isCheckingUpdate = false,
  onInstallClick,
  onCheckForUpdate,
  onApplyUpdate,
  onClose,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadedFile, setDownloadedFile] = useState<'html' | 'url' | null>(null);
  const [platformTab, setPlatformTab] = useState<PlatformTab>(() =>
    isIOS ? 'ios' : isAndroid ? 'android' : 'desktop',
  );

  useEffect(() => {
    if (open) {
      setPlatformTab(isIOS ? 'ios' : isAndroid ? 'android' : 'desktop');
      setDownloadedFile(null);
      setCopiedLink(false);
    }
  }, [open, isIOS, isAndroid]);

  const appUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/';
    return window.location.origin;
  }, []);

  const installOpenUrl = useMemo(() => {
    const safeOrigin = appUrl.replace(/\/+$/, '');
    return `${safeOrigin}/?install=1`;
  }, [appUrl]);

  if (!open) return null;

  const handleNativeInstall = async () => {
    const accepted = await onInstallClick();
    if (accepted) {
      onClose();
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard?.writeText(appUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadHtml = () => {
    if (downloadAppLauncherFile(appUrl)) {
      setDownloadedFile('html');
      window.setTimeout(() => setDownloadedFile(null), 2500);
    }
  };

  const handleDownloadUrlShortcut = () => {
    if (downloadDesktopShortcutFile(appUrl)) {
      setDownloadedFile('url');
      window.setTimeout(() => setDownloadedFile(null), 2500);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-modal-title"
      data-testid="pwa-install-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#2A4A3E] bg-[#13261F] p-6 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Ludo Mission অ্যাপ আইকন"
              className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/40 shrink-0"
            />
            <div>
              <h2 id="pwa-modal-title" className="text-lg font-bold text-[#F4EFE6]">
                অ্যাপ ডাউনলোড ও ইনস্টল করুন
              </h2>
              <p className="text-xs text-[#9BB2A7]">
                Ludo Mission · Android, iPhone ও ডেস্কটপ অ্যাপ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#9BB2A7] hover:text-white hover:bg-[#1C382E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isInstalled ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#1A352A] border border-[#2D5A47] p-4 flex items-center gap-3 text-sm text-[#D1FAE5]">
              <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0" />
              <span>অ্যাপটি আপনার ডিভাইসে ইনস্টল করা আছে।</span>
            </div>

            {onCheckForUpdate && (
              <button
                type="button"
                data-testid="pwa-check-update-btn"
                disabled={isCheckingUpdate}
                onClick={() => void (needRefresh && onApplyUpdate ? onApplyUpdate() : onCheckForUpdate())}
                className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#E2C258] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                {needRefresh
                  ? 'নতুন আপডেট প্রস্তুত — এখনই চালু করুন'
                  : isCheckingUpdate
                    ? 'আপডেট খোঁজা হচ্ছে...'
                    : 'সর্বশেষ আপডেট চেক ও রিলোড করুন'}
              </button>
            )}

            <p className="text-xs text-[#9BB2A7] leading-relaxed">
              নোট: ফোনের পুরোনো ক্যাশ বা Shared লিংক আপডেট না হওয়ার কারণে নতুন পরিবর্তন না দেখালে উপরের বাটনে চাপুন, অথবা শেয়ার লিংক থেকে নতুন করে ইনস্টল করুন।
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {isInstallable && (
              <button
                type="button"
                data-testid="pwa-native-install-btn"
                onClick={() => void handleNativeInstall()}
                className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-[#0C1814] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[#E2C258] transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                এখনই সরাসরি অ্যাপ ইনস্টল করুন
              </button>
            )}

            <a
              href={installOpenUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="pwa-open-browser-link"
              className={`w-full min-h-[46px] rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                isInstallable
                  ? 'bg-[#1A352A] border border-[#2E5B49] text-[#F4EFE6] hover:bg-[#234537]'
                  : 'bg-[#D4AF37] text-[#0C1814] hover:bg-[#E2C258]'
              }`}
            >
              <ExternalLink className="w-4 h-4" />
              ব্রাউজারে খুলে সরাসরি ইনস্টল করুন
            </a>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="pwa-download-html-btn"
                onClick={handleDownloadHtml}
                className="min-h-[44px] px-3 rounded-xl border border-[#2E5B49] bg-[#0C1814] text-xs font-semibold text-[#F4EFE6] hover:bg-[#1A352A] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {downloadedFile === 'html' ? (
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 text-[#D4AF37]" />
                )}
                {downloadedFile === 'html' ? 'ডাউনলোড হয়েছে' : 'অ্যাপ লঞ্চার (.html)'}
              </button>

              <button
                type="button"
                data-testid="pwa-copy-app-link-btn"
                onClick={() => void handleCopyLink()}
                className="min-h-[44px] px-3 rounded-xl border border-[#2A4A3E] bg-[#0C1814] text-xs font-semibold text-[#F4EFE6] hover:bg-[#1A352A] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#D4AF37]" />
                )}
                {copiedLink ? 'লিংক কপি হয়েছে' : 'অ্যাপ লিংক কপি'}
              </button>
            </div>

            {/* Platform-specific guide */}
            <div className="rounded-xl bg-[#0C1814] border border-[#233F34] p-3.5 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'android', label: 'Android' },
                    { id: 'ios', label: 'iPhone / iOS' },
                    { id: 'desktop', label: 'PC / ডেস্কটপ' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPlatformTab(tab.id)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      platformTab === tab.id
                        ? 'bg-[#1F4234] border border-[#34D399]/60 text-[#F4EFE6]'
                        : 'bg-[#13261F] text-[#9BB2A7] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {platformTab === 'ios' ? (
                <div className="space-y-1.5 text-[#D6E2DC]">
                  <p className="font-semibold text-[#F4EFE6] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#D4AF37]" />
                    iPhone / iPad (Safari)-তে ইনস্টল নিয়ম:
                  </p>
                  <ol className="space-y-1 list-decimal list-inside text-[#B7C7BE]">
                    <li>
                      Safari ব্রাউজারে <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#D4AF37]" />{' '}
                      <strong>Share</strong> বাটনে চাপুন।
                    </li>
                    <li>
                      নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন এবং <strong>Add</strong> চাপুন।
                    </li>
                  </ol>
                </div>
              ) : platformTab === 'android' ? (
                <div className="space-y-1.5 text-[#B7C7BE]">
                  <p className="font-semibold text-[#F4EFE6] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#D4AF37]" />
                    Android ফোনে ইনস্টল নিয়ম:
                  </p>
                  <ol className="space-y-1 list-decimal list-inside">
                    <li>
                      উপরের <strong>ব্রাউজারে খুলে সরাসরি ইনস্টল করুন</strong> বাটনে চাপুন।
                    </li>
                    <li>
                      Chrome মেনু (⋮) থেকে <strong>Install app</strong> বা <strong>Add to Home screen</strong> নির্বাচন করুন।
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2 text-[#B7C7BE]">
                  <p className="font-semibold text-[#F4EFE6] flex items-center gap-1.5">
                    <Monitor className="w-4 h-4 text-[#D4AF37]" />
                    Windows / Mac ডেস্কটপ ইনস্টল:
                  </p>
                  <p>
                    Chrome বা Edge-এর অ্যাড্রেস বারের ডানদিকে থাকা <strong>Install</strong> আইকনে চাপুন অথবা নিচের ডেস্কটপ শর্টকাট ডাউনলোড করুন।
                  </p>
                  <button
                    type="button"
                    data-testid="pwa-download-url-btn"
                    onClick={handleDownloadUrlShortcut}
                    className="w-full min-h-[38px] rounded-lg bg-[#13261F] border border-[#2E5B49] text-[#F4EFE6] font-semibold hover:bg-[#1A352A] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {downloadedFile === 'url' ? (
                      <Check className="w-3.5 h-3.5 text-[#34D399]" />
                    ) : (
                      <FileDown className="w-3.5 h-3.5 text-[#D4AF37]" />
                    )}
                    {downloadedFile === 'url'
                      ? 'শর্টকাট ডাউনলোড হয়েছে'
                      : 'PC ডেস্কটপ শর্টকাট ডাউনলোড (.url)'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[42px] rounded-xl border border-[#2A4A3E] text-[#D6E2DC] text-sm font-medium hover:bg-[#1A352A] transition-colors cursor-pointer"
        >
          বন্ধ করুন
        </button>
      </div>
    </div>
  );
};
