export function monitorError(error, area = 'Dữ liệu giám sát') {
    const code = String(error?.code || 'unknown').replace('functions/', '');
    const descriptions = {
        unauthenticated: 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để đồng bộ.',
        'permission-denied': 'Tài khoản chưa được cấp quyền cho bài thi này.',
        unavailable: 'Không liên lạc được máy chủ. Hệ thống sẽ thử lại.',
        'deadline-exceeded': 'Máy chủ phản hồi quá lâu. Hệ thống sẽ thử lại.',
        'not-found': 'Chưa tìm thấy dịch vụ hoặc dữ liệu cần dùng. Kiểm tra triển khai máy chủ.',
        internal: 'Máy chủ gặp lỗi xử lý. Cần kiểm tra log dịch vụ examMonitoring.',
        'resource-exhausted': 'Dịch vụ đang quá tải hoặc hết hạn mức. Hệ thống sẽ thử lại chậm hơn.',
    };
    const trace = error?.details?.requestId;
    return `${area}: ${descriptions[code] || error?.message || 'Chưa đồng bộ được.'}${trace ? ` Mã tra cứu: ${trace}.` : ''} [${code}]`;
}
