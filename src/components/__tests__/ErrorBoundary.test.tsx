import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from '../ErrorBoundary';

const Broken = () => { throw new Error('no WebGL'); };

describe('ErrorBoundary', () => {
    beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => { vi.restoreAllMocks(); });

    it('loses only the broken part, not the page around it', () => {
        render(<main>Work<ErrorBoundary fallback={<p>Plain background</p>}><Broken /></ErrorBoundary></main>);
        expect(screen.getByText('Work')).toBeInTheDocument();
        expect(screen.getByText('Plain background')).toBeInTheDocument();
    });

    it('works again on the next page', () => {
        const at = (key: string, page: JSX.Element) => <ErrorBoundary resetKey={key} fallback={<p>Failed</p>}>{page}</ErrorBoundary>;
        const { rerender } = render(at('/blog', <Broken />));
        expect(screen.getByText('Failed')).toBeInTheDocument();
        rerender(at('/', <p>Home</p>));
        expect(screen.getByText('Home')).toBeInTheDocument();
    });
});
