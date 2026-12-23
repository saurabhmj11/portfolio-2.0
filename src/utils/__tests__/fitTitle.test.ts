import { describe, it, expect } from 'vitest';
import { fitTitle } from '../fitTitle';

describe('fitTitle', () => {
    it('lets only very long names wrap between their words', () => {
        expect(fitTitle('OneOfficeAutomation (.com)', '4.5rem').text).toBe('One\u200bOffice\u200bAutomation (.com)');
        expect(fitTitle('ElectroNeek', '4.5rem').text).toBe('ElectroNeek');
    });

    it('sizes by the longest word and never above the maximum', () => {
        expect(fitTitle('Doc AI', '4.5rem').fontSize).toBe('min(4.5rem, 45.0cqi)');
        expect(fitTitle('ElectroNeek', '4.5rem').fontSize).toBe('min(4.5rem, 12.3cqi)');
    });
});
