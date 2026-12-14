import { profileNotificationDetails, newUnreadNotifications, notificationAction, notificationDetails } from './notificationDetails';

test('opens a support case ahead of associated work and displays the learner, class and resource', () => {
    const item = { type: 'student_request', caseDocId: 'internal-12', relatedCaseId: 'CB-123' };
    const details = notificationDetails(item, {
        studentName: 'Học viên A', className: 'LTWD-0008', caseCode: 'CB-123',
        resourceTitle: 'Kiểm tra lần 2', resourceType: 'exam',
    });
    expect(details).toMatchObject({ studentName: 'Học viên A', className: 'LTWD-0008',
        caseCode: 'CB-123', resourceTitle: 'Kiểm tra lần 2' });
    expect(notificationAction(item, details, false).to).toBe('/interventions/internal-12');
    expect(notificationAction(item, details, true).to).toBe('/student-care?view=detail&caseId=internal-12');
});

test('routes learners to their work and staff to the matching grade view', () => {
    const assignment = { type: 'grade', assignmentId: 'a1' };
    const exam = { type: 'grade', examId: 'e1' };
    for (const [item, route, id] of [[assignment, 'assignments', 'a1'], [exam, 'exams', 'e1']]) {
        expect(notificationAction(item, notificationDetails(item), true).to).toBe(`/${route}?work=${id}`);
        expect(notificationAction(item, notificationDetails(item), false).to).toBe(`/${route}?viewScore=${id}`);
    }
});

test('uses the resolved profile photo even when the notification already has a student name', () => {
    const item = {
        type: 'student_request',
        context: { studentName: 'Học viên A', studentPhoto: 'https://example.com/unverified.png' },
    };
    const studentPhoto = 'https://example.com/approved.png';
    expect(notificationDetails(item, { studentPhoto })).toMatchObject({ studentName: 'Học viên A', studentPhoto });
    expect(notificationDetails(item).studentPhoto).toBeUndefined();
});

test('establishes the inbox baseline without replaying it and announces each new unread item once', () => {
    const item = key => ({ key, isRead: false });
    const baseline = newUnreadNotifications([item('old')]);
    expect(baseline.next).toEqual([]);
    const incoming = [item('new'), { key: 'already-read', isRead: true }, item('old')];
    expect(newUnreadNotifications(incoming, baseline.keys).next).toEqual([item('new')]);
    expect(newUnreadNotifications([], baseline.keys).next).toEqual([]);
    expect(newUnreadNotifications(incoming, baseline.keys).next).toEqual([]);
});

describe('profile notifications in the admin feed', () => {
    const users = [{key:'a', displayName:'Học viên A', photoURL:'approved'}, {key:'b', displayName:'Học viên B'}];
    const rooms = [{className:'A1',studentIds:['a']},{className:'B1',studentIds:['b']},{className:'A2',studentIds:['a']}];
    test.each(['Gửi ảnh mới','Xin xem lại ảnh','Gợi ý chụp lại'])('enriches %s from the directory', title => {
        const item = {type:'profile_review',title,profileId:'a',message:'Mở hồ sơ để xem chi tiết.'};
        const result = profileNotificationDetails(item,users,rooms);
        expect(result).toMatchObject({studentName:'Học viên A',studentPhoto:'approved',className:'A1 · A2',photoEvent:true});
        expect(result.profileSummary).not.toBe(item.message);
        expect(notificationAction(item,result,false).to).toBe('/users?history=a');
    });
    test('studentId fallback links to the same person and keeps field names', () => {
        const item = {type:'profile_review',title:'Ưu tiên · Cập nhật hồ sơ',studentId:'b',message:'Họ tên · Trường học'};
        const result = profileNotificationDetails(item,users,rooms);
        expect(result).toMatchObject({studentName:'Học viên B',className:'B1',studentPhoto:undefined,photoEvent:false});
        expect(result.profileSummary).toContain(item.message);
        expect(notificationAction(item,result,false).to).toBe('/users?history=b');
        expect(notificationAction({...item,type:'profile_result'},result,true).to).toBe('/profile');
    });
    test('missing student never borrows another profile', () => {
        const result = profileNotificationDetails({profileId:'missing',receiverName:'Admin'},users,rooms);
        expect(result.studentName).toBe('Chưa có tên học viên');
        expect(result.studentPhoto).toBeUndefined();
    });
});
