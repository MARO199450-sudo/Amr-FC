import React, { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../utils/i18n';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useLanguage();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  // Suppress when already running in standalone installed PWA mode
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#131B24] hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 rounded-xl transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        <span>{t('تثبيت التطبيق', 'Install App')}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md bg-[#131B24] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-display font-bold text-white">
                  {t('تثبيت تطبيق Amr FC على جهازك', 'Install Amr FC on Your Device')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t('إغلاق', 'Close')}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-sm text-slate-300 leading-relaxed bg-[#0B1117] border border-white/10 rounded-xl p-4">
                <p className="flex items-center gap-2 flex-wrap">
                  <span>{t('1. اضغط على زر', '1. Tap the')}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white/10 rounded text-white text-xs">
                    <Share className="w-3.5 h-3.5" />
                    {t('مشاركة (Share)', 'Share')}
                  </span>
                  <span>{t('في شريط متصفح Safari.', 'button in Safari.')}</span>
                </p>
                <p>
                  {t('2. مرّر للأسفل واختر ', '2. Scroll down and choose ')}
                  <strong className="text-white">
                    {t('إضافة إلى الشاشة الرئيسية (Add to Home Screen)', 'Add to Home Screen')}
                  </strong>
                  .
                </p>
                <p>
                  {t('3. اضغط ', '3. Tap ')}
                  <strong className="text-emerald-400">{t('إضافة', 'Add')}</strong>
                  {t(' وسيعمل التطبيق كتطبيق مستقل بدون إنترنت.', ' to run as a standalone offline-ready app.')}
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-slate-300 leading-relaxed bg-[#0B1117] border border-white/10 rounded-xl p-4">
                <p>
                  {t(
                    'التطبيق جاهز للعمل دون إنترنت. إذا لم تظهر نافذة التثبيت التلقائية (مثل العرض داخل إطار المعاينة):',
                    'The app is ready to work offline. If the automatic install prompt does not appear (e.g., inside an embedded preview):'
                  )}
                </p>
                <p>
                  {t(
                    '1. افتح رابط التطبيق مباشرة في نافذة متصفح مستقلة (Chrome أو Edge أو متصفح الهاتف).',
                    '1. Open the app URL directly in a standalone browser tab (Chrome, Edge, or mobile browser).'
                  )}
                </p>
                <p>
                  {t('2. اضغط على أيقونة ', '2. Click the ')}
                  <strong className="text-emerald-400">{t('تثبيت (Install)', 'Install')}</strong>
                  {t(' في شريط العنوان أو اختر ', ' icon in the address bar or select ')}
                  <strong className="text-white">{t('إضافة إلى الشاشة الرئيسية', 'Add to Home Screen')}</strong>.
                </p>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-xl transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>{t('تم نسخ رابط التطبيق', 'App link copied')}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>{t('نسخ رابط التطبيق لفتحه في المتصفح', 'Copy App Link to Open in Browser')}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors"
            >
              {t('فهمت', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
