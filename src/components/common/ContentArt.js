import React from 'react';
import { ReactComponent as HomeArt } from '../../assets/koboyo/cartoon-house.svg';
import { ReactComponent as LearningArt } from '../../assets/koboyo/cartoon-backpack.svg';
import { ReactComponent as RoadmapArt } from '../../assets/koboyo/cartoon-map.svg';
import { ReactComponent as ScheduleArt } from '../../assets/koboyo/cartoon-calendar.svg';
import { ReactComponent as GradesArt } from '../../assets/koboyo/cartoon-bar-chart.svg';
import { ReactComponent as BookArt } from '../../assets/koboyo/cartoon-book-open.svg';
import { ReactComponent as MaterialsArt } from '../../assets/koboyo/cartoon-folder.svg';
import { ReactComponent as AssignmentArt } from '../../assets/koboyo/cartoon-notebook.svg';
import { ReactComponent as ExamArt } from '../../assets/koboyo/cartoon-clipboard-check.svg';
import { ReactComponent as ProjectArt } from '../../assets/koboyo/cartoon-rocket.svg';
import { ReactComponent as ReportArt } from '../../assets/koboyo/cartoon-document.svg';
import { ReactComponent as ClassroomArt } from '../../assets/koboyo/cartoon-teacher.svg';
import { ReactComponent as PeopleArt } from '../../assets/koboyo/cartoon-users.svg';
import { ReactComponent as DataArt } from '../../assets/koboyo/cartoon-database.svg';
import { ReactComponent as CareArt } from '../../assets/koboyo/cartoon-headset.svg';
import { ReactComponent as QuestionArt } from '../../assets/koboyo/cartoon-answer.svg';
import { ReactComponent as AccountArt } from '../../assets/koboyo/cartoon-student.svg';
import { ReactComponent as CertificateArt } from '../../assets/koboyo/cartoon-agreement.svg';
import { ReactComponent as PrivacyArt } from '../../assets/koboyo/cartoon-shield-check.svg';
import { ReactComponent as SearchArt } from '../../assets/koboyo/cartoon-magnifying-glass.svg';
import { ReactComponent as EmptyArt } from '../../assets/koboyo/cartoon-empty-box.svg';
import { ReactComponent as AwardArt } from '../../assets/koboyo/cartoon-award.svg';
import { ReactComponent as SecureArt } from '../../assets/koboyo/cartoon-lock.svg';
import { ReactComponent as MessagesArt } from '../../assets/koboyo/cartoon-inbox.svg';
import '../../styles/contentArt.css';

const artwork = {
  home: HomeArt,
  learning: LearningArt,
  roadmap: RoadmapArt,
  schedule: ScheduleArt,
  grades: GradesArt,
  book: BookArt,
  materials: MaterialsArt,
  assignment: AssignmentArt,
  exam: ExamArt,
  project: ProjectArt,
  report: ReportArt,
  classroom: ClassroomArt,
  people: PeopleArt,
  data: DataArt,
  care: CareArt,
  question: QuestionArt,
  account: AccountArt,
  certificate: CertificateArt,
  privacy: PrivacyArt,
  search: SearchArt,
  empty: EmptyArt,
  award: AwardArt,
  secure: SecureArt,
  messages: MessagesArt,
};

export default function ContentArt({ name }) {
  const Artwork = artwork[name];
  return Artwork ? <Artwork className="cd-content-art" data-content-art={name} aria-hidden="true" focusable="false" /> : null;
}
