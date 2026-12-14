import { getFunctions, httpsCallable } from 'firebase/functions';

export async function databaseConsole(action, options = {}) {
    const result = await httpsCallable(getFunctions(), 'databaseConsole')({ action, ...options });
    return result.data;
}
