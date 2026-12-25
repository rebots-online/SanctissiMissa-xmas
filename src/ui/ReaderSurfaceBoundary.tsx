import { Component, type ErrorInfo, type ReactNode } from 'react';
import { debugEvent } from '../core/diagnostics/store.ts';

interface Props {
  surface: string;
  onReturn: () => void;
  returnLabel?: string;
  children: ReactNode;
}
interface State { failed: boolean; attempt: number }

/** Isolate a route surface from persistent app chrome; retain its actual error. */
export default class ReaderSurfaceBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> { return { failed: true }; }

  componentDidCatch(error: Error, info: ErrorInfo) {
    debugEvent('reader', 'surface.error', {
      surface: this.props.surface,
      error,
      componentStack: info.componentStack,
    }, 'error');
  }

  render() {
    if (this.state.failed) {
      return <section className="reader-surface-error" role="alert">
        <h2>{this.props.surface} could not load</h2>
        <p>The error was recorded in Diagnostics. Retry this surface or return without losing your place elsewhere.</p>
        <div className="reader-surface-error-actions">
          <button type="button" className="lib-btn primary"
            onClick={() => this.setState(s => ({ failed: false, attempt: s.attempt + 1 }))}>Retry</button>
          <button type="button" className="lib-btn" onClick={this.props.onReturn}>{this.props.returnLabel ?? 'Return to Holy Mass'}</button>
        </div>
      </section>;
    }
    return <ReaderSurfaceAttempt key={this.state.attempt}>{this.props.children}</ReaderSurfaceAttempt>;
  }
}
function ReaderSurfaceAttempt({ children }: { children: ReactNode }) { return children; }

/** Non-reference navigation keeps existing rendering semantics. */
export function ReaderSurfaceScope({ active, ...props }: Props & { active: boolean }) {
  return active ? <ReaderSurfaceBoundary {...props} /> : props.children;
}
