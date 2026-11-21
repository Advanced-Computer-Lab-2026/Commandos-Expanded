import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, Planner;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom' });
  Planner = (await server.ssrLoadModule('/src/components/advisor/PlanTermAssignmentGrid.jsx')).default;
});
after(async () => { await server?.close(); });
const terms = [{ academicYear: '2026/2027', termSeason: 'Spring', creditHourLimit: 6 }, { academicYear: '2026/2027', termSeason: 'Summer', creditHourLimit: 10 }];
const course = (id, extra = {}) => ({ id, code: id, name: `Course ${id}`, creditHours: 4, offeringSeason: 'All', availableTerms: ['2026/2027:Spring'], prerequisiteCodes: [], ...extra });
const render = (courses, assignments, extra = {}) => renderToStaticMarkup(h(Planner, {
  context: { remainingCourses: courses, terms, notice: 'Existing server rules' },
  termsPlan: assignments, onChange() {}, ...extra,
}));

test('assigned courses retain one editable row and correct per-term totals', () => {
  const html = render([course('CSEN 1001'), course('CSEN 1002')], [{ ...terms[0], courses: [{ course: { _id: 'CSEN 1001' }, isExitExam: false }] }]);
  assert.equal((html.match(/aria-label="Term for CSEN 1001"/g) || []).length, 1);
  assert.match(html, /1 unassigned/);
  assert.match(html, /<strong>4 \/ 6<\/strong>/);
  assert.match(html, /<strong>0 \/ 10<\/strong>/);
  assert.match(html, /<option value="0" selected="">Spring 2026\/2027/);
});

test('approved exit exams need no assignment and never consume taught hours', () => {
  const html = render([course('TAUGHT'), course('EXAM', { exitExamApproved: true, creditHours: 8 })], [{ ...terms[0], courses: [{ course: 'TAUGHT' }, { course: 'EXAM', isExitExam: true }] }]);
  assert.doesNotMatch(html, /aria-label="Term for EXAM"/);
  assert.match(html, /All courses covered/);
  assert.match(html, /Approved exit exams · 8 credits/);
  assert.match(html, /<strong>4 \/ 6<\/strong>/);
  assert.doesNotMatch(html, /Credit-hour limit exceeded/);
});

test('offering, credit-limit and obsolete-assignment issues remain actionable', () => {
  const html = render([course('A', { availableTerms: [], creditHours: 8 })], [{ ...terms[0], courses: [{ course: 'A' }, { course: 'REMOVED' }] }]);
  assert.match(html, /No offering/);
  assert.match(html, /Credit-hour limit exceeded/);
  assert.match(html, /Remove outdated assignments/);
  assert.match(html, /<details class="planner-help">/);
});

test('saving disables manual and automatic assignments', () => {
  const html = render([course('A')], [], { disabled: true });
  assert.match(html, /<fieldset disabled=""/);
  assert.match(html, /disabled=""[^>]*>Auto-assign all courses/);
  assert.match(html, /role="combobox"[^>]*disabled=""/);
});
