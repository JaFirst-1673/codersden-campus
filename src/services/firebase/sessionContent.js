import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { cancelledLesson, lessonModule, matchesModule } from '../../utils/learningSessions';

export async function saveSessionContent(lesson, classroom, materialIds, changes) {
    const lessonRef = doc(db, 'lessons', lesson.key);
    const previousMaterials = lesson.materialIds || [];
    const updatedMaterials = previousMaterials.filter(id => materialIds.includes(id))
        .concat(materialIds.filter(id => !previousMaterials.includes(id)));
    const materialChanged = JSON.stringify(previousMaterials) !== JSON.stringify(updatedMaterials);
    if (!changes.length && !materialChanged) return;

    await runTransaction(db, async tx => {
        const currentLesson = (await tx.get(lessonRef)).data();
        if (!currentLesson || currentLesson.classId !== classroom.key || cancelledLesson(currentLesson)
            || lessonModule(currentLesson) !== lessonModule(lesson)
            || JSON.stringify(currentLesson.materialIds || []) !== JSON.stringify(previousMaterials)) {
            throw new Error('Buổi học vừa thay đổi. Hãy mở lại danh sách nội dung.');
        }
        const subjectId = currentLesson.subjectId || classroom.subjectId;
        const newMaterials = updatedMaterials.filter(id => !previousMaterials.includes(id));
        const [materials, work] = await Promise.all([
            Promise.all(newMaterials.map(id => tx.get(doc(db, 'learning_materials', id)))),
            Promise.all(changes.map(({ collection, id }) => tx.get(doc(db, collection, id)))),
        ]);

        if (materials.some(snapshot => {
            const material = snapshot.data();
            return !material || material.subjectId !== subjectId || !matchesModule(material, currentLesson);
        })) throw new Error('Có tài liệu đã được chuyển sang môn hoặc học phần khác.');
        if (work.some((snapshot, index) => {
            const item = snapshot.data();
            const change = changes[index];
            return !item || item.classId !== classroom.key || !matchesModule(item, currentLesson)
                || item.lessonId !== change.previous;
        })) throw new Error('Có bài vừa được thay đổi. Hãy mở lại danh sách nội dung.');

        if (materialChanged) tx.update(lessonRef, { materialIds: updatedMaterials });
        work.forEach((snapshot, index) => tx.update(snapshot.ref, {
            lessonId: changes[index].linked ? lesson.key : null,
        }));
    });
}
