import app from './firebaseAuth';
import { getStorage } from 'firebase/storage';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

export { auth, firebaseConfig } from './firebaseAuth';
export default app;

// 2. Khởi tạo Firestore (Database) với Cache
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager() 
  })
});

export const storage = getStorage(app);
