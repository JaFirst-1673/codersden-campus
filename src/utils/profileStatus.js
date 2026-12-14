import { hasRole } from './roles';

export const requiresStudentPhoto = profile => hasRole(profile, 'student') && !hasRole(profile, ['admin', 'teacher', 'coordinator']);

export const hasStudentPhoto = profile => Boolean(profile?.photoURL && profile.studentPhoto?.url === profile.photoURL
    && profile.studentPhoto?.status === 'approved');
export const hasSubmittedStudentPhoto = profile => profile?.studentPhoto?.status === 'pending' || hasStudentPhoto(profile);
export const visibleProfilePhoto = profile => requiresStudentPhoto(profile) && !hasStudentPhoto(profile) ? undefined : profile?.photoURL;

export const studentPersonalProfileComplete = profile => profile?.studentProfileComplete === true && profile.studentProfileVersion === 2;
