# Student loading and responsive changes — 2026-10-14

## Implemented
- UserContext subscribes only to enrolled classes, the learner/linked child and relevant teachers for student/parent accounts. Staff retains its existing directory.
- Shared `subscribeIn` handles multiple Firestore `in` batches, waits for initial batches, and releases listeners and result maps on cleanup.
- Dashboard subscribes to assignment/submission and exam/result collections only for tabs needing them. Heavy report/submission/result components load on demand. Hidden tab trees unmount. Removed duplicate notification subscription.
- Schedule listens to related classes (or the selected class), stores small event objects, and cleans up on navigation.
- Student gradebook listens to definitions and lessons for the selected class, plus the student's own results. Subject queries use only associated IDs.
- Learning materials and support use enrolled-class/subject scope. Certificate updates are live.
- Capstone member directory is local to the selected class/project page rather than retained globally.
- PCAP question queries exclude non-PCAP objectives. Progress is live; theory imports no longer start permanent listeners. Module and LO readers load selected content only.
- Learner assignment/exam/report URLs resolve to learner tabs before loading staff management pages.
- Responsive stylesheet covers learner shell, touch controls, text wrapping, tablet navigation, study forms, result views, PCAP readers and safe-area spacing.

## Limits / follow-up
- Firestore returns whole documents. Lesson documents still contain class attendance/report maps; learning-material documents may contain full HTML. True field-level bandwidth reduction needs separate lightweight metadata documents and matching backend write paths.
- Dashboard overview legitimately needs lesson/assignment/exam summaries. Own submission/result history is still fetched in relevant views because legacy records do not consistently carry classId.
- PCAP overview still needs the PCAP-specific question pools for module statistics, badge calculations and mock-paper construction. This is not a per-question fetch design.
- Real-time is implemented through onSnapshot; no fixed latency or RAM reduction percentage has been measured.
- Existing persistent Firestore disk cache remains enabled for quick revisits/offline reads; disk cache is different from mounted React state.
- Production build completed successfully during implementation. Phone dashboard and tablet gradebook/support were viewed with the existing student session. Browser connection became unavailable before a complete device/page visual pass; all device/flow combinations are not verified.
- No production deployment or new student submissions performed.
