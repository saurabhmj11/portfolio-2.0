import { Component, type ReactNode } from 'react';

interface ErrorBoundaryProps {
    children: ReactNode;
    /** Shown instead if something inside breaks. Nothing by default. */
    fallback?: ReactNode;
    /** Try one fresh load first: after an update, an open tab may ask for files that are gone. */
    reload?: boolean;
    /** Try again when this changes, e.g. on another page. */
    resetKey?: string;
}

const KEY = 'portfolio:reloaded-at';

/** One reload a minute at most, so a real fault can never loop. */
function reloadOnce(): boolean {
    try {
        if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(KEY)) < 60000) return false;
        sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
        return false;
    }
    window.location.reload();
    return true;
}

/** Keeps one broken part (no WebGL, a file that didn't load) from taking the whole page down. */
class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: unknown) {
        if (this.props.reload && /import|module|chunk|preload/i.test(String(error))) reloadOnce();
    }

    componentDidUpdate(prev: ErrorBoundaryProps, prevState: { failed: boolean }) {
        if (this.state.failed && prevState.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
    }

    render() {
        return this.state.failed ? this.props.fallback ?? null : this.props.children;
    }
}

export default ErrorBoundary;
