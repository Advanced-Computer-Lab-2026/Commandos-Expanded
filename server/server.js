import dotenv from 'dotenv';
import advisingChatRoutes from './routes/advisingChatRoutes.js';
import advisingMeetingRoutes from './routes/advisingMeetingRoutes.js';
import { AdvisingMeeting, AdvisingNote, MeetingSlot, MeetingReminder } from './models/AdvisingMeeting.js';
import { ChatMessage, ChatThread, ChatTyping } from './models/AdvisingChat.js';
import Notification from './models/Notification.js';
import PaymentAttempt from './models/PaymentAttempt.js';
import FinancialReversalRequest from './models/FinancialReversalRequest.js';
import ProbationEmailDelivery from './models/ProbationEmailDelivery.js';
import CalendarConnection from './models/CalendarConnection.js';
import CalendarOAuthState from './models/CalendarOAuthState.js';
import AcademicFutureScenario from './models/AcademicFutureScenario.js';
import calendarRoutes from './routes/calendarRoutes.js';
import { startNotificationJobs } from './services/notificationJobsService.js';
dotenv.config({ quiet: true });

import express from 'express';
import cors from 'cors';
import connectDB from "./config/db.js";
import authRoutes from './routes/authRoutes.js';
import userAccountRoutes from './routes/userAccountRoutes.js';
import academicTermRoutes from './routes/academicTermRoutes.js';
import courseCatalogueRoutes from './routes/courseCatalogueRoutes.js';
import studentRoutes from './routes/studentRoutes.js';
import { adminErrorHandler } from './middleware/adminErrorHandler.js';
import { pathToFileURL } from 'node:url';
import studentDetailRoutes from './routes/studentDetailRoutes.js';
import advisorManagementRoutes from './routes/advisorManagementRoutes.js';
import advisorStudentDirectoryRoutes from './routes/advisorStudentDirectoryRoutes.js';
import academicHistoryRoutes from './routes/academicHistoryRoutes.js';
import studentPortalRoutes from './routes/studentPortalRoutes.js';
import scheduleTemplateRoutes from './routes/scheduleTemplateRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import courseOfferingRoutes from './routes/courseOfferingRoutes.js';
import studentScheduleViewRoutes from './routes/studentScheduleViewRoutes.js';
import advisingRoutes from './routes/advisingRoutes.js';
import bachelorProjectRoutes from './routes/bachelorProjectRoutes.js';
import financialRoutes from './routes/financialRoutes.js';
import notificationRoutes from './routes/notification.routes.js';
import eligibleSwapRoutes from './routes/eligibleSwapRoutes.js';
import termReplicationRoutes from './routes/termReplicationRoutes.js';
import scheduleAuditRoutes from './routes/scheduleAuditRoutes.js';
import workflowDashboardRoutes from './routes/workflowDashboardRoutes.js';
import studentSlotChangeRoutes from './routes/studentSlotChangeRoutes.js';
import slotChangeAdjudicationRoutes from './routes/slotChangeAdjudicationRoutes.js';
import graduationPlanRoutes from './routes/graduationPlanRoutes.js';
import exitExamRoutes from './routes/exitExamRoutes.js';
import extraHoursWorkflowRoutes from './routes/extraHoursWorkflowRoutes.js';
import advisingOverviewRoutes from './routes/advisingOverviewRoutes.js';
import scheduleLifecycleRoutes from './routes/scheduleLifecycleRoutes.js';
import scheduleValidationRoutes from './routes/scheduleValidationRoutes.js';

const app = express();
app.disable('x-powered-by');

app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
);

app.use(express.json({ verify: (req, res, buffer) => {
  if (req.originalUrl === '/api/financial/stripe/webhook') req.rawBody = Buffer.from(buffer);
} }));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'Commandos-Expanded API running',
    timestamp: new Date(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userAccountRoutes);
app.use('/api/academic-terms', academicTermRoutes);
app.use('/api/course-catalogue', courseCatalogueRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/student-portal', studentPortalRoutes);
app.use('/api/student-details', studentDetailRoutes);
app.use('/api/advisors', advisorManagementRoutes);
app.use('/api/advisor-students', advisorStudentDirectoryRoutes);
app.use('/api/academic-history', academicHistoryRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/schedule-templates', scheduleTemplateRoutes);
app.use('/api/student-slot-changes', studentSlotChangeRoutes);
app.use('/api/slot-change-adjudication', slotChangeAdjudicationRoutes);
app.use('/api/graduation-plans', graduationPlanRoutes);
app.use('/api/exit-exams', exitExamRoutes);

import userRoutes from './routes/userRoutes.js';
import gradPlanGovernanceRoutes from './routes/gradPlanGovernanceRoutes.js';

app.use('/api/users', userRoutes);
app.use('/api/grad-plan-governance', gradPlanGovernanceRoutes);
app.use('/api/course-offerings', courseOfferingRoutes);
app.use('/api/student-schedule-view', studentScheduleViewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/eligible-swaps', eligibleSwapRoutes);
app.use('/api/term-replication', termReplicationRoutes);
app.use('/api/schedule-audit', scheduleAuditRoutes);
app.use('/api/workflow-dashboard', workflowDashboardRoutes);
app.use('/api/calendar', calendarRoutes);

/* Yassin Sprint 1 */
app.use('/api/advising-chat', advisingChatRoutes);
app.use('/api/meetings', advisingMeetingRoutes);
app.use('/api/advising', advisingRoutes);
app.use('/api/bachelor-project', bachelorProjectRoutes);
app.use('/api/financial', financialRoutes);
app.use('/api/extra-hours', extraHoursWorkflowRoutes);
app.use('/api/advising-overview', advisingOverviewRoutes);
app.use('/api/schedule-lifecycle', scheduleLifecycleRoutes);
app.use('/api/schedule-validation', scheduleValidationRoutes);

app.use(adminErrorHandler);

export default app;

const PORT = process.env.PORT || 5000;

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await connectDB();

  await Promise.all([ChatMessage.init(), ChatThread.init(), ChatTyping.init(), Notification.init(), ProbationEmailDelivery.init(), CalendarConnection.init(), CalendarOAuthState.init(), AcademicFutureScenario.init(), PaymentAttempt.init(), FinancialReversalRequest.init(), AdvisingMeeting.init(), AdvisingNote.init(), MeetingSlot.init(), MeetingReminder.init()]);
  startNotificationJobs();

  app.listen(PORT, () => {
    console.log(`Backend running on port ${PORT}`);
  });
}
