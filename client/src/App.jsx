import SlotChangeRequestDetailsPage from './pages/staff/SlotChangeRequestDetailsPage';
import AdvisingMeetingsPage from './pages/advising/AdvisingMeetingsPage';
import ExtraHoursRequestDetailsPage from './pages/coordinator/ExtraHoursRequestDetailsPage';
import TemplateEditorPage from './pages/coordinator/TemplateEditorPage';
import NotificationBell from './components/common/NotificationBell';
import { createBrowserRouter, createRoutesFromElements, RouterProvider, Outlet, Route, Navigate, useLocation } from 'react-router-dom';
import AdminLayout from './components/admin/AdminLayout';
import AcademicTermsPage from './pages/admin/AcademicTermsPage';
import CourseCataloguePage from './pages/admin/CourseCataloguePage';
import CourseOfferingsPage from './pages/admin/CourseOfferingsPage';
import CreateOfferingWizard from './pages/admin/CreateOfferingWizard';
import EditOfferingWizard from './pages/admin/EditOfferingWizard';
import LoginPage from './pages/auth/LoginPage';
import UserAccountsPage from './pages/admin/UserAccountsPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import './components/admin/admin.css';

import CoordinatorLayout from './components/coordinator/CoordinatorLayout';
import StudentDirectoryPage from './pages/coordinator/StudentDirectoryPage';
import StudentDetailPage from './pages/coordinator/StudentDetailPage';
import AdvisorManagementPage from './pages/coordinator/AdvisorManagementPage';
import StudentAdvisorManagementPage from './pages/coordinator/StudentAdvisorManagementPage';
import ScheduleTemplatesPage from './pages/coordinator/ScheduleTemplatesPage';
import GradPlanReviewListPage from './pages/coordinator/GradPlanReviewListPage';
import ExtraHoursRequestsPage from './pages/coordinator/ExtraHoursRequestsPage';

import AdvisingStudentListPage from './pages/advisor/AdvisingStudentListPage';
import AcademicHistoryPage from './pages/academic/AcademicHistoryPage';
import StudentDashboard from './pages/student/StudentDashboard';
import { AdvisingDraftSchedulePage, MandatoryRemovalRequestsPage } from './components/advisor/BachelorProjectSelectModal';
import RegisteredCoursesPage from './pages/student/RegisteredCoursesPage';
import RequestSlotChangePage from './pages/student/RequestSlotChangePage';
import ProfilePage from './pages/profile/ProfilePage';
import StudentSchedulePage from './pages/schedule/studentSchedules';
import SwapSchedulesPage from './pages/schedule/SwapSchedulesPage';
import AuthProvider from './context/AuthContext';
import { useAuth, homeForRole, profileForRole } from './context/authSession';
import ProtectedRoute from './components/auth/ProtectedRoute';
import SessionStatus from './components/auth/SessionStatus';
import './components/auth/auth.css';
import AdvisingStudentDetailPage from './pages/advisor/AdvisingStudentDetailPage';
import SchedulingPreferencesPage from './pages/student/SchedulingPreferencesPage';
import TranscriptPage from './pages/academic/TranscriptPage';
import GraduationPlanBuilderPage from './pages/advisor/GraduationPlanBuilderPage';
import AdvisorExitExamPage from './pages/advisor/AdvisorExitExamPage';
import DropRequestsPage from './pages/advisor/DropRequestsPage';
import { ExitExamReviewPage } from './pages/coordinator/ExitExamDecisionModal';
import AcceptedGradPlanPage from './pages/student/AcceptedGradPlanPage';
import AcademicFutureSimulatorPage from './pages/student/AcademicFutureSimulatorPage';
import WalletPage from './pages/student/WalletPage';
import ExtraHoursSettlementPage from './pages/student/ExtraHoursSettlementPage';
import PendingWorkPage from './pages/coordinator/PendingWorkPage';
import StaffStudentSchedulesPage from './pages/schedule/StaffStudentSchedulesPage';
import ScheduleAuditHistoryPage from './pages/coordinator/ScheduleAuditHistoryPage';
import SlotChangeAdjudicationPage from './pages/staff/SlotChangeAdjudicationPage';
import FinancialRecordsPage, { FinancialRecordDetailsPage, CoordinatorExtraHoursTabs } from './pages/staff/FinancialRecordsPage';

function StudentDashboardRoute() {
  const { user } = useAuth();
  return user.role === 'Advising Student' ? <Navigate to="/student/profile" replace /> : <StudentDashboard />;
}

function HomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  return <Navigate to={homeForRole(user?.role)} replace />;
}

function ProfileRedirect() {
  const { user } = useAuth();
  return <Navigate to={profileForRole(user.role)} replace />;
}

function AdvisorGraduationPlansRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/advisor/graduation-plans/drafts', search, hash }} replace />;
}


const router = createBrowserRouter(createRoutesFromElements(
  <Route element={<AuthProvider><div className="app-container"><Outlet /></div></AuthProvider>}>
            <Route path="/" element={<HomeRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Dynamic Profile Redirect */}
            <Route element={<ProtectedRoute />}>
              <Route path="/profile" element={<ProfileRedirect />} />
              <Route element={<AdminLayout />}><Route path="/notifications" element={<NotificationBell fullPage />} /></Route>
            </Route>

            {/* Admin Workspace */}
            <Route element={<ProtectedRoute roles={['Administrator']} />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<Navigate to="academic-terms" replace />} />
                <Route path="academic-terms" element={<AcademicTermsPage />} />
                <Route path="course-catalogue" element={<CourseCataloguePage />} />
                <Route path="course-offerings" element={<CourseOfferingsPage />} />
                <Route path="course-offerings/new" element={<CreateOfferingWizard />} />
                <Route path="course-offerings/edit/:id" element={<EditOfferingWizard />} />
                <Route path="users" element={<UserAccountsPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="students" element={<StudentDirectoryPage basePath="/admin/students" />} />
                <Route path="students/:id" element={<StudentDetailPage basePath="/admin/students" />} />
                <Route path="students/:id/schedule" element={<StudentSchedulePage />} />
                <Route path="student-schedules" element={<StaffStudentSchedulesPage />} />
                <Route path="schedule-audit" element={<ScheduleAuditHistoryPage />} />
                <Route path="financial-records" element={<FinancialRecordsPage />} />
                <Route path="financial-records/:id" element={<FinancialRecordDetailsPage />} />
              </Route>
            </Route>

            {/* Coordinator Workspace */}
            <Route element={<ProtectedRoute roles={['Coordinator', 'Administrator']} />}>
              <Route path="/coordinator" element={<CoordinatorLayout />}>
                <Route index element={<Navigate to="students" replace />} />
                <Route path="students" element={<StudentDirectoryPage />} />
                <Route path="students/:id" element={<StudentDetailPage />} />
                <Route path="students/:id/schedule" element={<StudentSchedulePage />} />
                <Route path="student-schedules" element={<StaffStudentSchedulesPage />} />
                <Route path="schedule-audit" element={<ScheduleAuditHistoryPage />} />
                <Route element={<ProtectedRoute roles={['Coordinator']} />}>
                  <Route path="meetings" element={<Navigate to="/coordinator/students" replace />} />
                  <Route path="extra-hours-requests" element={<CoordinatorExtraHoursTabs />}>
                    <Route index element={<ExtraHoursRequestsPage />} />
                    <Route path="request/:id" element={<ExtraHoursRequestDetailsPage />} />
                    <Route path="financial-records" element={<FinancialRecordsPage />} />
                    <Route path="financial-records/:id" element={<FinancialRecordDetailsPage />} />
                  </Route>
                  <Route path="pending-work" element={<PendingWorkPage />} />
                  <Route path="mandatory-removal-requests" element={<MandatoryRemovalRequestsPage />} />
                  <Route path="slot-changes" element={<SlotChangeAdjudicationPage />} />
                  <Route path="slot-changes/:requestId" element={<SlotChangeRequestDetailsPage />} />
                  <Route path="students/:studentId/draft" element={<AdvisingDraftSchedulePage />} />
                  <Route path="students/:studentId/history" element={<AcademicHistoryPage />} />
                  <Route path="students/:studentId/transcript" element={<TranscriptPage />} />
                  <Route path="advisors" element={<AdvisorManagementPage />} />
                  <Route path="student-advisors" element={<StudentAdvisorManagementPage />} />
                  <Route path="schedule-templates" element={<ScheduleTemplatesPage />} />
                  <Route path="schedule-templates/:templateId/edit" element={<TemplateEditorPage />} />
                  <Route path="advising-students" element={<Navigate to="/coordinator/students" replace />} />
                  <Route path="graduation-plans" element={<GradPlanReviewListPage />} />
                <Route path="exit-exams" element={<ExitExamReviewPage />} />
                  <Route path="advising-students/:id" element={<StudentDetailPage />} />
                </Route>
                <Route path="profile" element={<ProfilePage />} />
              </Route>
            </Route>

          {/* Advisor Workspace */}
            <Route element={<ProtectedRoute roles={['Advisor']} />}>
              <Route path="/advisor" element={<CoordinatorLayout />}>
                <Route index element={<Navigate to="advising-students" replace />} />
                <Route path="dashboard" element={<Navigate to="/advisor/advising-students" replace />} />
                <Route path="advising-students" element={<AdvisingStudentListPage />} />
                <Route path="meetings" element={<AdvisingMeetingsPage />} />
                <Route path="drop-requests" element={<DropRequestsPage />} />
                <Route path="slot-changes" element={<SlotChangeAdjudicationPage />} />
                  <Route path="slot-changes/:requestId" element={<SlotChangeRequestDetailsPage />} />
                <Route path="advising-students/:id" element={<AdvisingStudentDetailPage />} />
                <Route path="students/:studentId/draft" element={<AdvisingDraftSchedulePage />} />
                <Route path="graduation-plans" element={<AdvisorGraduationPlansRedirect />} />
                <Route path="graduation-plans/drafts" element={<GraduationPlanBuilderPage />} />
                <Route path="exit-exams" element={<AdvisorExitExamPage />} />
                <Route path="students" element={<Navigate to="/advisor/advising-students" replace />} />
                <Route path="students/:studentId/transcript" element={<TranscriptPage />} />
                <Route path="students/:id/schedule" element={<StudentSchedulePage />} />
                <Route path="student-schedules" element={<StaffStudentSchedulesPage />} />
                <Route
                  path="students/:id"
                  element={<StudentDetailPage basePath="/advisor/students" />}
                />
                <Route
                  path="students/:studentId/history"
                  element={<AcademicHistoryPage />}
                />
                <Route path="profile" element={<ProfilePage />} />
              </Route>
            </Route>

            {/* Student Workspace */}                                                                                                                                      
            <Route element={<ProtectedRoute roles={['Normal Student', 'Advising Student']} />}>
              <Route path="/student" element={<CoordinatorLayout />}>
                <Route index element={<HomeRedirect />} />
                <Route path="dashboard" element={<StudentDashboardRoute />} />
                <Route path="future-simulator" element={<AcademicFutureSimulatorPage />} />
                <Route element={<ProtectedRoute roles={['Advising Student']} />}>
                  <Route path="history" element={<AcademicHistoryPage />} />
                </Route>
                <Route path="registered-courses" element={<RegisteredCoursesPage />} />
                <Route path="calendar" element={<Navigate to="/student/schedule" replace />} />
                <Route element={<ProtectedRoute roles={['Advising Student']} />}>
                  <Route path="preferences" element={<SchedulingPreferencesPage />} />
                  <Route path="meetings" element={<AdvisingMeetingsPage />} />
                  <Route path="request-slot-change" element={<RequestSlotChangePage />} />
                  <Route path="graduation-plan" element={<AcceptedGradPlanPage />} />
                  <Route path="transcript" element={<TranscriptPage />} />
                </Route>
                <Route path="wallet" element={<WalletPage />} />
                <Route path="extra-hours-payment" element={<ExtraHoursSettlementPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="schedule" element={<StudentSchedulePage />} />
                <Route element={<ProtectedRoute roles={['Normal Student']} />}>
                  <Route path="swap" element={<SwapSchedulesPage />} />
                </Route>
              </Route>
            </Route>

            <Route path="/account" element={<Navigate to="/profile" replace />} />
            <Route path="*" element={<HomeRedirect />} />
  </Route>
));

// Route definitions require a fresh router after a development update. Keeping
// the old router can send newly added detail URLs through the home redirect.
if (import.meta.hot) {
  import.meta.hot.accept(() => window.location.reload());
}

export default function App() { return <RouterProvider router={router} />; }
