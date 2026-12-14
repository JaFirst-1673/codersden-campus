/* --- File: src/utils/useUrlState.js ---
   Hook dùng chung để đồng bộ 1 trạng thái (tab đang chọn, ID đang xem...) với
   URL — giống cách các hệ thống ERP hoạt động: mỗi tab/mục đang xem đều có
   địa chỉ URL riêng, copy link gửi cho người khác sẽ mở đúng ngay chỗ đó,
   bấm Back/Forward của trình duyệt cũng di chuyển đúng giữa các tab/mục.

   Cách dùng cơ bản (thay cho useState thông thường):
     const [activeTab, setActiveTab] = useUrlState('tab', 'overview');
     <Tabs activeKey={activeTab} onChange={setActiveTab} ... />
   → URL sẽ tự động thành ...?tab=overview, đổi tab thành ...?tab=assignments

   Dùng cho việc xem chi tiết 1 mục theo ID:
     const [examId, setExamId] = useUrlState('examId', null);
     onClick={() => setExamId(item.key)}  → URL: ...?examId=abc123
     Đóng modal: setExamId(null)          → tự xoá param khỏi URL
*/
import { useSearchParams } from 'react-router-dom';

export function useUrlState(paramName, defaultValue = null, aliases = []) {
    const [searchParams, setSearchParams] = useSearchParams();
    const rawValue = searchParams.get(paramName) ?? aliases.map(alias => searchParams.get(alias)).find(value => value !== null) ?? null;
    const value = rawValue !== null ? rawValue : defaultValue;

    const setValue = (newValue) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            aliases.forEach(alias => next.delete(alias));
            if (newValue === null || newValue === undefined || newValue === '') {
                next.delete(paramName);
            } else {
                next.set(paramName, newValue);
            }
            return next;
        });
    };

    return [value, setValue];
}