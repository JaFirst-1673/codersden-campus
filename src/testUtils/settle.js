import { act } from '@testing-library/react';

// Flush pending updates after an immediately resolved or rejected API mock.
// Works with fake clocks without advancing scheduled retries.
export async function settle() {
    await act(async () => { await Promise.resolve(); });
}
