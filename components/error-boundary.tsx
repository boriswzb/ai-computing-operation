'use client';

import { Component, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * 通用错误边界组件
 * 捕获子组件渲染错误，防止白屏，并提供重试按钮
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string }) {
    console.error('[ErrorBoundary]', error.message, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="p-6 bg-slate-900 border border-red-800/50 rounded-xl max-w-lg mx-auto my-8">
          <div className="flex items-center gap-2 text-red-400 font-semibold mb-3">
            <span>⚠️</span>
            <span>组件渲染异常</span>
          </div>
          <pre className="text-xs text-slate-400 bg-slate-950/50 p-3 rounded overflow-auto max-h-32 mb-4">
            {this.state.error?.message || '未知错误'}
          </pre>
          <button
            onClick={this.handleRetry}
            className="text-sm px-4 py-2 bg-red-800 hover:bg-red-700 text-white rounded-lg transition-colors"
          >
            重试
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
