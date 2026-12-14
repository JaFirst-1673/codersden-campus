import { getFunctions, httpsCallable } from 'firebase/functions';

export async function listLearnerCapstoneSubmissions(projectId) {
  const { data } = await httpsCallable(getFunctions(), 'listLearnerCapstoneSubmissions')(
    projectId ? { projectId } : {}
  );
  return data;
}
