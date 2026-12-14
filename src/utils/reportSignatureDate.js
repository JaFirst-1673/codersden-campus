import moment from 'moment';

export function reportSignatureDate(timestamp) {
    const date = timestamp?.toDate?.() ?? timestamp;
    return date && moment(date).isValid() ? moment(date).format('HH:mm · DD/MM/YYYY') : '';
}

// A publication predating the explicit teacher action is not a signature.
export function teacherIssued(report) {
    return Boolean(report?.isPublished && report.publicationVersion && report.teacherIssue?.uid &&
        report.teacherIssue.version === report.publicationVersion && report.publisherName?.trim() &&
        reportSignatureDate(report.lastUpdated));
}
