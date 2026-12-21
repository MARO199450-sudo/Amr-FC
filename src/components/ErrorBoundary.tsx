import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'حدث خطأ غير متوقع في التطبيق.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        if (parsed.error.includes('Quota exceeded')) {
          readable = 'تم الوصول للحد اليومي المجاني لقاعدة البيانات السحابية. سيتجدد الحد غداً.';
        } else if (parsed.error.toLowerCase().includes('permission')) {
          readable = 'تعذر الوصول للبيانات السحابية بسبب صلاحيات الحساب. تأكد من تسجيل الدخول بحساب جوجل.';
        } else {
          readable = parsed.error;
        }
      }
    } catch {
      // Keep original message if not JSON
    }
    return { hasError: true, message: readable };
  }

  override render() {
    if (this.state.hasError) {
      const isEn = document.documentElement.lang === 'en';
      return (
        <div
          dir={isEn ? 'ltr' : 'rtl'}
          className="min-h-screen bg-[#0B1117] text-slate-100 flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-[#131B24] border border-white/10 rounded-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-display font-bold text-white">
              {isEn ? 'Temporary Sync Error' : 'حدث خلل مؤقت أثناء المزامنة'}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isEn ? 'Reload App' : 'إعادة تحميل التطبيق'}</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
