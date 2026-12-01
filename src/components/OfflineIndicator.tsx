import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { LanguageCode } from '../types/assessment';

interface OfflineIndicatorProps {
  lang: LanguageCode;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lang }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  const isBM = lang === 'ms';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 shadow-lg print:hidden"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
      <span>
        {isBM
          ? 'Mod luar talian — borang & semakan masih berfungsi. Sambung internet untuk simpan ke Google Drive/Sheets.'
          : 'Offline mode — forms remain usable. Reconnect to sync with Google Drive/Sheets.'}
      </span>
    </div>
  );
};
