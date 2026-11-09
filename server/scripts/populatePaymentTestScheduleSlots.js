import 'dotenv/config';
import mongoose from 'mongoose';
import { loadModels } from './seedSupport.js';

const qaEmails = ['payqa.wallet@student.guc.edu.eg', 'payqa.gateway@student.guc.edu.eg'];
const dayOrder = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const startOptions = ['09:00', '11:00', '13:00', '15:00'];
const durationMinutes = 90;
const two = value => String(value).padStart(2, '0');
const timeAfter = (time, duration) => {
  const [hour, minute] = time.split(':').map(Number);
  const value = hour * 60 + minute + duration;
  return `${two(Math.floor(value / 60))}:${two(value % 60)}`;
};
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const conflictsWithAnotherCourse = (assigned, candidate, courseId) => overlaps(assigned, candidate)
  && String(assigned.course?._id || assigned.course || '') !== String(courseId);

let connected = false;
try {
  if (process.env.NODE_ENV === 'production') throw new Error('Payment QA schedule setup is disabled in production.');
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  connected = true;
  if (mongoose.connection.name !== 'test') throw new Error(`Refusing to modify database "${mongoose.connection.name}"; payment QA fixtures require the test database.`);
  const term = await models.AcademicTerm.findOne({ isCurrent: true }).lean();
  if (!term) throw new Error('There is no current academic term.');
  const students = await models.User.find({ email: { $in: qaEmails }, role: 'Advising Student' }).select('_id email major currentSemester').lean();
  if (students.length !== qaEmails.length) throw new Error('Both payment QA student accounts must exist before adding course slots.');

  const plans = [];
  const changedOfferings = new Map();
  const offeringsByCourse = new Map();
  const coursesById = new Map();
  const schedulesToUpdate = new Map();
  for (const student of students) {
    const schedule = await models.Schedule.findOne({ student: student._id, term: term._id, scheduleType: 'Advising' }).lean();
    if (!schedule) throw new Error(`No current advising schedule exists for ${student.email}.`);
    const requests = await models.ExtraHoursRequest.find({ student: student._id, term: term._id, coordinatorDecision: 'Approved' }).sort({ _id: 1 }).lean();
    if (!requests.length) throw new Error(`No approved extra-hours test requests exist for ${student.email}.`);
    const occupied = [...(schedule.assignedSlots || [])];
    let courseIndex = 0;
    for (const request of requests) {
      for (const item of request.requestedCourses || []) {
        const course = await models.Course.findById(item.course).select('code name lectureHours tutorialHours labHours').lean();
        if (!course) throw new Error(`A test request refers to missing course ${item.course}.`);
        coursesById.set(String(course._id), course);
        let offering = await models.CourseOffering.findOne({ course: course._id, term: term._id });
        const isNew = !offering;
        if (!offering) offering = new models.CourseOffering({ course: course._id, term: term._id,
          academicYear: term.academicYear, season: term.season, isPublished: true,
          eligibleMajorGroups: [{ major: student.major || 'CS', semester: student.currentSemester || 5 }], slots: [] });
        const components = ['lecture', 'tutorial', 'lab'].filter(component => Number(course[`${component}Hours`]) > 0);
        if (!components.length) components.push('lecture');
        const added = [];
        for (const [componentIndex, componentType] of components.entries()) {
          const hasUsableSlot = offering.slots.some(slot => slot.componentType === componentType
            && !occupied.some(existing => conflictsWithAnotherCourse(existing, slot, course._id)));
          if (hasUsableSlot) {
            const existing = offering.slots.find(slot => slot.componentType === componentType
              && !occupied.some(current => conflictsWithAnotherCourse(current, slot, course._id)));
            occupied.push({ course: course._id, day: existing.day, startTime: existing.startTime, endTime: existing.endTime });
            continue;
          }
          let placement;
          const preferredDay = courseIndex % dayOrder.length;
          const preferredStarts = [componentIndex, ...startOptions.map((_, index) => index).filter(index => index !== componentIndex)]
            .map(index => startOptions[index]);
          const preferredDays = [...dayOrder.slice(preferredDay), ...dayOrder.slice(0, preferredDay)];
          for (const day of preferredDays) {
            for (const startTime of preferredStarts) {
              const candidate = { day, startTime, endTime: timeAfter(startTime, durationMinutes) };
              if (!occupied.some(existing => conflictsWithAnotherCourse(existing, candidate, course._id))) { placement = candidate; break; }
            }
            if (placement) break;
          }
          if (!placement) throw new Error(`Could not find a conflict-free test slot for ${course.code}.`);
          const dayIndex = dayOrder.indexOf(placement.day);
          const slot = { componentType, major: student.major || 'CS', groupNumber: schedule.studyGroup || '1',
            ...(componentType !== 'lecture' ? { tutorialNumber: '1' } : {}), ...placement,
            room: `C7.${201 + dayIndex * 3 + componentIndex}`, maxCapacity: 40,
            assignedStudentCount: 0, remainingCapacity: 40, instructor: 'Test Schedule Instructor' };
          offering.slots.push(slot);
          added.push({ componentType, ...placement, room: slot.room });
          occupied.push({ ...placement, course: course._id });
        }
        const wasPublished = offering.isPublished;
        if (!offering.isPublished) offering.isPublished = true;
        offeringsByCourse.set(String(course._id), offering);
        if (isNew || added.length || !wasPublished) changedOfferings.set(String(offering._id || `${course._id}`), offering);
        plans.push({ student: student.email, course: course.code, offeringCreated: isNew,
          offeringPublished: Boolean(offering.isPublished), slotsAdded: added });
        courseIndex += 1;
      }
    }

    const scheduleCourseChanges = [];
    const scheduleDocument = await models.Schedule.findById(schedule._id);
    const assigned = [...(scheduleDocument.assignedSlots || [])].map(slot => slot.toObject?.() || slot);
    for (const selected of scheduleDocument.selectedCourses || []) {
      const courseId = String(selected.course?._id || selected.course);
      const course = coursesById.get(courseId) || await models.Course.findById(courseId).select('code name lectureHours tutorialHours labHours').lean();
      if (!course) continue;
      coursesById.set(courseId, course);
      const offering = offeringsByCourse.get(courseId) || await models.CourseOffering.findOne({ course: courseId, term: term._id, isPublished: true }).lean();
      if (!offering) continue;
      for (const componentType of ['lecture', 'tutorial', 'lab']) {
        if (!(Number(course[`${componentType}Hours`]) > 0)
          || assigned.some(slot => String(slot.course?._id || slot.course) === courseId && slot.componentType === componentType)) continue;
        const slot = offering.slots.find(candidate => candidate.componentType === componentType
          && !assigned.some(existing => overlaps(existing, candidate)));
        if (!slot) continue;
        const mapped = { course: course._id, courseOffering: offering._id, slotId: slot._id, componentType,
          major: slot.major || student.major || 'Both', groupNumber: slot.groupNumber,
          tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime,
          endTime: slot.endTime, room: slot.room };
        assigned.push(mapped);
        scheduleDocument.assignedSlots.push(mapped);
        scheduleCourseChanges.push({ course: course.code, componentType, day: slot.day,
          startTime: slot.startTime, endTime: slot.endTime, room: slot.room });
      }
    }
    if (scheduleCourseChanges.length) {
      scheduleDocument.version += 1;
      schedulesToUpdate.set(String(scheduleDocument._id), scheduleDocument);
    }
    if (scheduleCourseChanges.length) plans.push({ student: student.email, alreadyPaidScheduleCourses: scheduleCourseChanges });
  }

  console.log(JSON.stringify({ database: mongoose.connection.name, term: term.name, mode: process.argv.includes('--apply') ? 'apply' : 'dry-run', plans }, null, 2));
  if (process.argv.includes('--apply')) {
    await mongoose.connection.transaction(async session => {
      for (const offering of changedOfferings.values()) await offering.save({ session });
      for (const schedule of schedulesToUpdate.values()) await schedule.save({ session });
    });
    console.log(`Saved ${changedOfferings.size} test course offering(s) and updated ${schedulesToUpdate.size} schedules with slots for courses already activated by payment. Future paid courses will receive their slots during activation.`);
  } else console.log('Dry run only. Pass --apply to add the listed slots to test offerings.');
} catch (error) {
  console.error('Payment QA slot setup failed:', error.message);
  process.exitCode = 1;
} finally {
  if (connected) await mongoose.disconnect();
}
