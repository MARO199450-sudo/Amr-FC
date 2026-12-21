import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { useLanguage } from '../utils/i18n';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useLanguage();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg border border-amber-400/40"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {t(
          'وضع عدم الاتصال — جميع كروتك وتشكيلاتك محفوظة محلياً',
          'Offline mode — all your cards and squads are saved locally'
        )}
      </span>
    </div>
  );
};
