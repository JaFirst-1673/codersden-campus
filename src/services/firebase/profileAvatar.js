import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { storage } from '../../firebaseConfig';
export { requiresStudentPhoto, hasStudentPhoto, hasSubmittedStudentPhoto, visibleProfilePhoto } from '../../utils/profileStatus';

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const maxFileSize = 8 * 1024 * 1024;

export async function readReportStudentPortrait(lessonId, studentId) {
    const readPortrait = httpsCallable(getFunctions(), 'readReportStudentPortrait');
    const { data } = await readPortrait({ lessonId, studentId });
    const portrait = data?.portrait;
    if (portrait === null) return null;
    if (typeof portrait !== 'string' || !portrait.startsWith('data:image/jpeg;base64,/9j/')) {
        throw new Error('Máy chủ chưa trả về ảnh đại diện hợp lệ.');
    }
    return portrait;
}

function loadImage(source) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const timeout = setTimeout(() => {
            image.src = '';
            reject(new Error('Tải ảnh quá lâu. Hãy thử lại hoặc chọn ảnh từ máy.'));
        }, 8000);
        image.referrerPolicy = 'no-referrer';
        image.onload = () => { clearTimeout(timeout); resolve(image); };
        image.onerror = () => {
            clearTimeout(timeout);
            reject(new Error('Không mở được ảnh. Hãy chọn một tệp ảnh khác.'));
        };
        image.src = source;
    });
}

export async function prepareAvatarFile(file) {
    if (!imageTypes.has(file.type) || !file.size || file.size > maxFileSize) {
        throw new Error('Chọn ảnh JPG, PNG hoặc WebP tối đa 8 MB.');
    }
    const source = URL.createObjectURL(file);
    try {
        const image = await loadImage(source);
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = Math.min(side, 512);
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2,
            side, side, 0, 0, canvas.width, canvas.height);
        const avatar = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .88));
        if (!avatar) throw new Error('Chưa xử lý được ảnh này. Hãy chọn ảnh khác.');
        return avatar;
    } finally {
        URL.revokeObjectURL(source);
    }
}

async function uploadAvatar(folder, uid, avatar) {
    const target = ref(storage, `${folder}/${uid}/${crypto.randomUUID()}.jpg`);
    await uploadBytes(target, avatar, { contentType: 'image/jpeg', cacheControl: 'private,max-age=3600' });
    return target;
}

export async function uploadProfileAvatar(uid, avatar) {
    const target = await uploadAvatar('profile-avatars', uid, avatar);
    return `https://firebasestorage.googleapis.com/v0/b/${target.bucket}/o/${encodeURIComponent(target.fullPath)}`;
}

export async function uploadStudentAvatar(user, avatar) {
    const target = await uploadAvatar('student-avatar-uploads', user.uid, avatar);
    return target.name;
}

export async function uploadAdminAvatar(uid, avatar) {
    return (await uploadAvatar('admin-avatar-uploads', uid, avatar)).name;
}

export function discardAdminAvatar(uid, name) {
    return deleteObject(ref(storage, `admin-avatar-uploads/${uid}/${name}`));
}

export function submitStudentAvatar(fileName, isOwnPhoto) {
    return httpsCallable(getFunctions(), 'setStudentAvatar')({ fileName, isOwnPhoto });
}

export async function saveStudentAvatar(user, avatar, isOwnPhoto) {
    return submitStudentAvatar(await uploadStudentAvatar(user, avatar), isOwnPhoto);
}
