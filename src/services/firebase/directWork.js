import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { subscribeIn } from './scopedSubscription';

export function subscribeDirectWork(name, studentId, onData, onError) {
    let individual, group;
    const publish = () => {
        if (individual && group) {
            onData([...new Map([...individual, ...group].map(row => [row.key, row])).values()]);
        }
    };
    const stopIndividual = subscribeIn(name, 'recipientId', [studentId], rows => {
        individual = rows;
        publish();
    }, onError, 1);
    const stopGroup = onSnapshot(collection(db, 'learnerWork', studentId, name), snapshot => {
        group = snapshot.docs.map(row => ({ ...row.data(), key: row.id }));
        publish();
    }, onError);
    return () => { stopIndividual(); stopGroup(); };
}
