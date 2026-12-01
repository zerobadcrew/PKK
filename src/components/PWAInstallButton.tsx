import React, { useState } from 'react';
import { Download, Smartphone, Share, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { LanguageCode } from '../types/assessment';

interface PWAInstallButtonProps {
  lang: LanguageCode;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ lang }) => {
  const { canInstall, isInstalled, isIOS, isAndroid, promptInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isBM = lang === 'ms';

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={isBM ? 'Pasang sebagai Aplikasi Android / Desktop' : 'Install as Android / Desktop App'}
        className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0"
      >
        {canInstall ? (
          <Download className="h-3.5 w-3.5" />
        ) : (
          <Smartphone className="h-3.5 w-3.5" />
        )}
        <span className="hidden sm:inline">
          {isBM ? 'Pasang Aplikasi' : 'Install App'}
        </span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={isBM ? 'Panduan Pemasangan Aplikasi' : 'App Installation Guide'}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white shrink-0">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isBM ? 'Pasang Aplikasi PKK Amali' : 'Install PKK Amali App'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isBM
                      ? 'Gunakan secara skrin penuh seperti aplikasi Android / iOS'
                      : 'Use full-screen like a native Android / iOS app'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label={isBM ? 'Tutup' : 'Close'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-700">
              {isIOS ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="font-semibold text-slate-900">
                    {isBM ? 'Langkah untuk iPhone / iPad (Safari):' : 'Steps for iPhone / iPad (Safari):'}
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-4">
                    <li>
                      {isBM ? (
                        <>
                          Tekan ikon <strong className="inline-flex items-center gap-1"><Share className="h-3 w-3 inline" /> Kongsi (Share)</strong> di bar bawah Safari.
                        </>
                      ) : (
                        <>
                          Tap the <strong className="inline-flex items-center gap-1"><Share className="h-3 w-3 inline" /> Share</strong> button in Safari.
                        </>
                      )}
                    </li>
                    <li>
                      {isBM
                        ? 'Tatal ke bawah dan pilih "Tambah ke Skrin Utama" (Add to Home Screen).'
                        : 'Scroll down and tap "Add to Home Screen".'}
                    </li>
                    <li>
                      {isBM ? 'Tekan "Tambah" (Add) di bahagian atas kanan.' : 'Tap "Add" in the top-right corner.'}
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <p className="font-semibold text-slate-900">
                    {isAndroid
                      ? isBM
                        ? 'Langkah untuk Android (Chrome):'
                        : 'Steps for Android (Chrome):'
                      : isBM
                        ? 'Langkah Pemasangan (Android Chrome / Desktop):'
                        : 'Installation Steps (Android Chrome / Desktop):'}
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-4">
                    <li>
                      {isBM
                        ? 'Buka pautan aplikasi ini terus di pelayar Google Chrome (bukan dalam mod pratonton/iframe).'
                        : 'Open this app URL directly in Google Chrome (outside preview/iframe mode).'}
                    </li>
                    <li>
                      {isBM
                        ? 'Tekan menu tiga titik (⋮) di penjuru atas kanan pelayar.'
                        : 'Tap the three-dot menu (⋮) in the top-right corner of Chrome.'}
                    </li>
                    <li>
                      {isBM
                        ? 'Pilih "Pasang aplikasi" (Install app) atau "Tambah ke skrin utama".'
                        : 'Choose "Install app" or "Add to Home screen".'}
                    </li>
                  </ol>
                </div>
              )}

              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <p>
                  {isBM
                    ? 'Projek ini telah lengkap dengan manifest PWA & sokongan Capacitor Android supaya anda juga boleh menjana fail .APK melalui PWABuilder (pwabuilder.com) atau GitHub Actions.'
                    : 'This project includes a complete PWA manifest and Capacitor Android config so you can also package a signed .APK via PWABuilder (pwabuilder.com) or GitHub Actions.'}
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                {isBM ? 'Faham' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
