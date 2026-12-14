import { learnerNavigationAccess } from './learnerNavigationAccess';

test('practice-only learners retain assignments and hide class learning sections', () => {
    const canVisit = learnerNavigationAccess(['student'], [{ type: 'Pathway', attendanceRequired: false }]);
    for (const path of ['/syllabus', '/learning-materials', '/projects', '/pcap', '/pcap-theory', '/pcap-practice']) {
        expect(canVisit(path)).toBe(false);
    }
    expect(canVisit('/assignments')).toBe(true);
    expect(canVisit('/gradebook')).toBe(true);
});

test('PCAP requires an eligible Pathway class, including legacy class data', () => {
    const classes = [{ attendanceRequired: false }, { type: 'group' }];
    const regular = learnerNavigationAccess(['student'], classes);
    expect(regular('/syllabus')).toBe(true);
    expect(regular('/pcap')).toBe(false);
    const pathway = learnerNavigationAccess(['student'], [...classes, { batchType: ' Pathway ' }]);
    expect(pathway('/pcap')).toBe(true);
    expect(learnerNavigationAccess(['teacher', 'student'], [])('/pcap')).toBe(true);
});
