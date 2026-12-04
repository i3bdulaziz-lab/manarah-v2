"use client";
// حاجز أخطاء: يحصر أي خطأ في واجهة جزء واحد (مثل المحلل) فلا تنهار الصفحة كلها
// ولا تضيع نتائج التحليل المحفوظة في حالة الصفحة.
import { Component, type ReactNode } from "react";
import { sanitize } from "@/lib/status";

interface Props {
  label: string;
  children: ReactNode;
  onClose?: () => void;
}

export default class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.label}]`, error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" className="m-4 border-s-2 border-red bg-red/10 px-4 py-3 text-[12.5px] leading-relaxed">
        <div className="font-bold">تعذّر عرض {this.props.label}</div>
        <p className="mt-1 text-mute">حدث خطأ في الواجهة. نتائج التحليل الحالية محفوظة ولم تتأثر.</p>
        <code className="mt-2 block break-words text-[11px] text-dim">{sanitize(`${error.name}: ${error.message}`, 200)}</code>
        <div className="mt-3 flex gap-4">
          <button onClick={() => this.setState({ error: null })} className="text-blue hover:underline">
            إعادة المحاولة
          </button>
          {this.props.onClose && (
            <button onClick={this.props.onClose} className="text-mute hover:text-ink">
              إغلاق
            </button>
          )}
        </div>
      </div>
    );
  }
}
