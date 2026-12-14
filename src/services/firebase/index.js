/**
 * firebase/index.js
 * Barrel export for all Firebase services
 */

// Import convenience exports
import * as userService from './userService';
import * as classService from './classService';
import * as examService from './examService';
import * as lessonService from './lessonService';

export * from './collections';
export * from './userService';
export * from './classService';
export * from './examService';
export * from './lessonService';

export const services = {
  user: userService,
  class: classService,
  exam: examService,
  lesson: lessonService,
};

const firebaseServices = {
  userService,
  classService,
  examService,
  lessonService,
};

export default firebaseServices;
