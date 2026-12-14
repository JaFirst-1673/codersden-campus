import { getFunctions, httpsCallable } from 'firebase/functions';

export async function changeOwnPassword(user, currentPassword, newPassword) {
    if (!user?.email) {
        throw Object.assign(new Error('Phiên đăng nhập không hợp lệ.'), { code: 'auth/user-token-expired' });
    }
    try {
        await httpsCallable(getFunctions(), 'changeProfilePassword')({ currentPassword, newPassword });
    } catch (error) {
        if (error.details?.field === 'currentPassword') error.code = 'auth/wrong-password';
        if (error.details?.field === 'newPassword') error.code = 'auth/weak-password';
        throw error;
    }
}

export function passwordChangeError(code) {
    switch (code) {
        case 'functions/unavailable':
        case 'functions/deadline-exceeded':
            return { message: 'Chưa xác nhận được kết quả. Hãy thử đăng nhập bằng mật khẩu mới sau ít phút.' };
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
            return { field: 'currentPassword', message: 'Mật khẩu hiện tại chưa đúng.' };
        case 'auth/weak-password':
        case 'auth/password-does-not-meet-requirements':
            return { field: 'newPassword', message: 'Mật khẩu mới chưa đáp ứng yêu cầu bảo mật. Hãy thử mật khẩu dài hơn, có chữ hoa, chữ thường và số.' };
        case 'auth/requires-recent-login':
        case 'auth/user-token-expired':
        case 'auth/invalid-user-token':
            return { message: 'Phiên đăng nhập đã hết hiệu lực. Hãy đăng nhập lại rồi đổi mật khẩu.' };
        case 'auth/too-many-requests':
            return { message: 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.' };
        case 'auth/network-request-failed':
            return { message: 'Kiểm tra kết nối mạng rồi thử lại.' };
        default:
            return { message: 'Chưa đổi được mật khẩu. Vui lòng thử lại.' };
    }
}
