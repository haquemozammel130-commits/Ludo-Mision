import React from 'react';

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
    return {
      hasError: true,
      message: error.message || 'অপ্রত্যাশিত ত্রুটি ঘটেছে।',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
      if (this.state.message.includes('insufficient permissions')) {
        friendly = 'এই কাজটি করার জন্য আপনার অনুমতি নেই বা সাইন-ইন প্রয়োজন।';
      }
      return (
        <div className="min-h-screen bg-[#0C1814] text-[#F4EFE6] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#244236] bg-[#13261F] p-6 space-y-4 text-center">
            <h1 className="text-xl font-bold text-[#F4EFE6]">কিছু একটা সমস্যা হয়েছে</h1>
            <p className="text-sm text-[#B7C7BE]">{friendly}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-[#0C1814] font-semibold text-sm hover:bg-[#E2C258] transition-colors cursor-pointer"
            >
              আবার চেষ্টা করুন
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
