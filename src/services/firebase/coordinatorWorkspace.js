import { getFunctions, httpsCallable } from 'firebase/functions';

export async function coordinatorWorkspace(action, fields = {}) {
    const response = await httpsCallable(getFunctions(), 'coordinatorWorkspace')({ ...fields, action });
    return response.data;
}
