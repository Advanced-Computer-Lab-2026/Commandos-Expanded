import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { workspaceNavigation } from '../src/components/layout/navigationConfig.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const normal = value => value.replace(/\r\n/g, '\n').trim();
const head = path => normal(git('show', `HEAD:${path}`));
const current = path => normal(readFileSync(`${root}/${path}`, 'utf8'));

test('all existing router definitions and auth gates are preserved exactly', () => {
  assert.equal(current('client/src/App.jsx'), head('client/src/App.jsx'));
});
test('Axios endpoints, payloads, JWT session, OAuth, payments, upload and blob API modules are unchanged', () => {
  const files = git('ls-files', 'client/src/api', 'client/src/context', 'client/src/components/auth').split('\n').filter(Boolean);
  for (const file of files) assert.equal(current(file), head(file), file);
});
test('all original stylesheets retain their original color declarations and tokens', () => {
  const files = git('ls-files', 'client/src/*.css', 'client/src/**/*.css').split('\n').filter(Boolean);
  for (const file of files) assert.equal(current(file), head(file), file);
});
test('nested records, edits and comparisons have an explicit parent route', () => {
  for (const [role, route, parent] of [
    ['Advisor', '/advisor/students/abc/transcript', '/advisor/advising-students/abc'],
    ['Coordinator', '/coordinator/students/abc', '/coordinator/students'],
    ['Administrator', '/admin/course-offerings/edit/abc', '/admin/course-offerings'],
    ['Coordinator', '/coordinator/extra-hours-requests/financial-records/abc', '/coordinator/extra-hours-requests/financial-records'],
    ['Normal Student', '/student/swap', '/student/schedule'],
  ]) assert.ok(workspaceNavigation(role, route).crumbs.some(crumb => crumb.to === parent), route);
});
test('top-level directories do not add a breadcrumb trail', () => {
  assert.ok(workspaceNavigation('Coordinator', '/coordinator/students').crumbs.every(crumb => !crumb.to));
});
