// Only expose the operations needed to initialise and maintain a session.
export { db } from '../../firebaseConfig';
export { collection, doc, getDocFromServer, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
export { subscribeToClasses } from './classService';
export { fetchFirestoreDoc } from '../../hooks/useFirestore';
export { checkStudentDevice, watchDeviceActivity } from './studentDevices';
