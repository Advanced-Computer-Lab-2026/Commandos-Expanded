import { referenceId } from './advisingRules.js';
import { normalizeOfferingCode } from './offeringValidation.js';

export function registeredCourseState(schedule, catalogue = []) {
  const byId = new Map(catalogue.map(course => [referenceId(course), course]));
  const courses = schedule?.selectedCourses || [];
  return {
    courses,
    ids: new Set(courses.map(row => referenceId(row.course)).filter(Boolean)),
    codes: new Set(courses.map(row => normalizeOfferingCode(row.courseCode || byId.get(referenceId(row.course))?.code)).filter(Boolean)),
    hours: courses.reduce((sum, row) => sum + Number(row.creditHours), 0),
  };
}

export function quoteAdditionalCourses(items, unusedAllowance) {
  // Apply unused allowance in selection order, without proportionally splitting
  // hours between courses. Whole-credit inputs produce whole extra-credit hours.
  let remaining = Math.max(0, unusedAllowance);
  const round = value => Math.round(value * 1e6) / 1e6;
  return items.map(item => {
    const ordinaryCreditHours = Math.min(remaining, item.creditHours);
    remaining = round(remaining - ordinaryCreditHours);
    const extraCreditHours = round(item.creditHours - ordinaryCreditHours);
    return { ...item, ordinaryCreditHours, extraCreditHours, subtotal:Math.round(extraCreditHours * item.pricePerHour * 100) / 100 };
  });
}
