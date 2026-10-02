import bcrypt from 'bcryptjs';
import { catalogue } from './seedCatalogue.js';
import { DEVELOPMENT_PASSWORD, Timetable } from './seedSupport.js';

export async function seedScenarios(models, writer) {
  const { ensure } = writer;
  const year=2026;
  const courses=new Map(), terms=new Map(), offerings=new Map(), templates=new Map();
  const now=new Date();
  const eventDate=new Date(Date.UTC(year,9,1,8));
  const accountPassword=process.env.SEED_DEV_PASSWORD || DEVELOPMENT_PASSWORD;
  if(accountPassword.length<12)throw new Error('SEED_DEV_PASSWORD must have at least 12 characters.');
  const password=await bcrypt.hash(accountPassword,12);
  // Parents first. Reused courses/terms are authoritative and never reset.
  for(const row of catalogue) {
    const { prerequisiteCodes,...fields }=row;
    const refs=prerequisiteCodes.map(code=>{
      if(!courses.has(code))throw new Error('Catalogue must be in prerequisite order: '+code);
      return courses.get(code);
    });
    courses.set(row.code,await ensure('Course',row.code,{
      ...fields,prerequisites:refs.map(c=>c._id),prerequisiteCodes:refs.map(c=>c.code),
    },{code:row.code}));
  }
  const hasCurrent=await models.AcademicTerm.exists({isCurrent:true});
  const termRows=[
    ['winter-2025','Development Winter 2025','2025/2026','Winter','2025-09-01','2026-01-31','2025-09-15','2026-01-15','2025-10-15T20:59:00Z','2025-10-31T20:59:00Z'],
    ['spring-2026','Development Spring 2026','2025/2026','Spring','2026-02-01','2026-06-30','2026-02-15','2026-06-15','2026-03-01T21:59:00Z','2026-03-15T21:59:00Z'],
    ['winter-2026','Development Winter 2026','2026/2027','Winter','2026-09-01','2027-01-31','2026-09-15','2027-01-15','2026-10-31T21:59:00Z','2026-11-07T21:59:00Z'],
    ['spring-2027','Development Spring 2027','2026/2027','Spring','2027-02-01','2027-06-30','2027-02-15','2027-06-15','2027-03-01T21:59:00Z','2027-03-15T21:59:00Z'],
    ['summer-2027','Development Summer 2027','2026/2027','Summer','2027-07-01','2027-08-31','2027-07-05','2027-08-25','2027-07-15T20:59:00Z','2027-07-20T20:59:00Z'],
  ];
  for(const [key,name,academicYear,season,termStartDate,termEndDate,teachingStartDate,teachingEndDate,advisingDeadline,normalStudentSwapDeadline] of termRows) {
    terms.set(key,await ensure('AcademicTerm',key,{name,academicYear,season,termStartDate,termEndDate,teachingStartDate,teachingEndDate,advisingDeadline,normalStudentSwapDeadline,isCurrent:key==='winter-2026'&&!hasCurrent},{name}));
  }
  const current=terms.get('winter-2026'), past=terms.get('winter-2025');
  const admin=await ensure('User','administrator',{fullName:'Mariam Saad',email:'dev.admin@guc.edu.eg',password,role:'Administrator'},{email:'dev.admin@guc.edu.eg'});
  const coordinator=await ensure('User','coordinator',{fullName:'Hassan Adel',email:'dev.coordinator@guc.edu.eg',password,role:'Coordinator'},{email:'dev.coordinator@guc.edu.eg'});
  const advisors=[];
  for(const [i,fullName] of ['Nadia Salem','Kareem Mansour','Dina Farouk','Omar ElSayed','Salma Nabil'].entries()) {
    const email='dev.advisor'+(i+1)+'@guc.edu.eg';
    advisors.push(await ensure('User','advisor-'+i,{fullName,email,password,role:'Advisor'},{email}));
  }
  const normalNames=['Amira Hassan','Youssef Nader','Farida Adel','Mahmoud Tarek','Nour Hesham','Karim Fouad','Leila Sherif','Ahmed Zaki','Hana Wael','Mostafa Samir','Sara Nabil','Adam Khaled'];
  const advisingNames=['Maya Saleh','Omar Yassin','Malak Fathy','Ziad Emad','Reem Kamal','Seif Mostafa','Jana Ashraf','Ali Hatem','Lina Gamal','Tamer Hossam','Nadine Amr','Basel Nasser'];
  const normalCodes=['CSEN 301','MATH 301','ELCT 301','AS 102'];
  const advisingCodes=['DMET 501','CSEN 501','CSEN 503','MATH 501'];
  const normalGroups=['CS-G31','CS-G32','DMET-G31','DMET-G32'];
  const workflow=['Draft','Ready for Student Review','Processed','Reopened','Awaiting Payment Choice','Processed','Deferred to Next Installment','Awaiting Payment Choice','Draft','Draft','Pending Approval','Draft'];
  const scheduleStatuses=['Draft','Ready for Student Review','Processed','Reopened','Draft','Processed','Ready for Student Review','Draft','Draft','Draft','Draft','Draft'];
  const normals=[],advising=[],inactive=[],seniors=[],roster=[];
  function history(semester,major,exclude=[]) {
    return [...courses.values()].filter(c=>c.recommendedSemester<semester && ['Both','None',major].includes(c.major) && !exclude.includes(c.code) && !c.code.startsWith('DEVE')).map(c=>({
      course:c._id,courseCode:c.code,grade:'B+',academicYear:'2025/2026',season:c.offeringSeason==='Spring'?'Spring':'Winter',creditHours:c.creditHours,
    }));
  }
  async function student(key,fullName,number,values) {
    const email='dev.'+fullName.toLowerCase().replaceAll(' ','.')+'@student.guc.edu.eg';
    const studentId='99-'+String(90000+number);
    const occupied=await models.User.findOne({studentId,email:{$ne:email}}).select('_id');
    if(occupied)throw new Error('Reserved development student ID is already used: '+studentId);
    return ensure('User',key,{fullName,email,studentId,password,faculty:'MET',gpa:1.8,isActive:true,...values},{email});
  }
  for(const [i,name] of normalNames.entries()) {
    let group=normalGroups[i%4];
    if(i===4)group='CS-G32';
    if(i===5)group='CS-G31'; // Final assignments after the completed swap below.
    const major=group.startsWith('CS-')?'CS':'DMET';
    const user=await student('normal-'+i,name,i+1,{role:'Normal Student',studentType:'Normal Student',major,currentSemester:3,studyGroup:group,workflowStatus:i===0?'Swap Request Open':[4,5].includes(i)?'Swap Completed':i===8?'Swap Withdrawn':'Schedule Assigned',completedCourses:history(3,major).filter(c=>c.courseCode!=='AS 102')});
    normals.push(user);
    roster.push({user,kind:'normal',index:i,group,codes:normalCodes,termKey:'winter-2026',status:'Processed'});
  }
  for(const [i,name] of advisingNames.entries()) {
    const major=i%2?'DMET':'CS', group=major+'-A5';
    const user=await student('advising-'+i,name,13+i,{
      role:'Advising Student',studentType:'Advising Student',major,currentSemester:5,studyGroup:group,
      gpa:i<4?3.8:2.1,academicStanding:i<4?'Probation':'Good Academic Standing',consecutiveProbationCount:i<2?2:i<4?1:0,
      assignedAdvisor:advisors[i%5]._id,workflowStatus:workflow[i],
      blockingStep:i===0?'Resolve lecture conflict':i===4?'Choose payment method':i===7?'Retry failed payment':i===10?'Coordinator approval':'None',
      advisingReasons:i<4?['Probation']:['Transfer from another major/university'],
      creditHourAllowance:18,walletBalance:i===5?1800:5000,completedCourses:history(5,major),
      failedCourses:i<4?[courses.get('CSEN 605')._id]:[],unattendedCourses:i===11?[courses.get('CSEN 605')._id]:[],
    });
    advising.push(user);
    roster.push({user,kind:'advising',index:i,group,codes:[...advisingCodes.filter(code=>!(i===9&&code==='CSEN 503')),...([5,6].includes(i)?['DEVE 701']:[])],termKey:'winter-2026',status:scheduleStatuses[i]});
  }
  for(const [i,name] of ['Heba Essam','Rami Ayman'].entries()) {
    const major=i?'DMET':'CS', group=i?'DMET-G31':'CS-G31';
    const user=await student('inactive-'+i,name,25+i,{role:'Normal Student',studentType:'Normal Student',major,currentSemester:5,isActive:false,studyGroup:group,workflowStatus:i?'Schedule Assigned':'Swap Expired',completedCourses:history(3,major).filter(c=>c.courseCode!=='AS 102').map(c=>({...c,academicYear:'2024/2025'}))});
    inactive.push(user);roster.push({user,kind:'historical',index:i,group,codes:normalCodes,termKey:'winter-2025',status:'Processed'});
  }
  const exitCodes=['CSEN 703','DMET 704','CSEN 703'];
  for(const [i,name] of ['Dalia Ibrahim','Fares Hussein','Rana Magdy'].entries()) {
    const major=i===1?'DMET':'CS';
    seniors.push(await student('senior-'+i,name,27+i,{role:'Advising Student',studentType:'Advising Student',major,currentSemester:10,assignedAdvisor:advisors[(i+2)%5]._id,advisingReasons:['Unattended courses'],workflowStatus:'Not Started',blockingStep:'Graduation review',bachelorProjectEligibility:true,completedCourses:history(11,major,[exitCodes[i]]),failedCourses:[courses.get(exitCodes[i])._id],walletBalance:2500}));
  }
  const planner=new Timetable();
  const offeringPlans=new Map();
  function addCohort(termKey,group,codes,major,semester,published=true) {
    for(const code of codes) {
      const key=termKey+'|'+code;
      if(!offeringPlans.has(key))offeringPlans.set(key,{termKey,code,groups:[],published});
      offeringPlans.get(key).groups.push({group,major,semester});
    }
  }
  for(const group of normalGroups)addCohort('winter-2026',group,normalCodes,group.startsWith('CS-')?'CS':'DMET',3);
  for(const major of ['CS','DMET'])addCohort('winter-2026',major+'-A5',[...advisingCodes,'DEVE 701'],major,5);
  for(const group of normalGroups)addCohort('winter-2025',group,normalCodes,group.startsWith('CS-')?'CS':'DMET',3);
  for(const code of ['CSEN 701','DMET 702','CSEN 704'])addCohort('winter-2026','W7-'+code.replaceAll(' ',''),[code],courses.get(code).major,7,false);
  for(const code of ['CSEN 202','MATH 203','ELCT 201','CSEN 403','MATH 401','CSEN 603'])addCohort('spring-2027','SP-'+code.replaceAll(' ',''),[code],courses.get(code).major,courses.get(code).recommendedSemester,false);
  for(const code of ['DEVE 703','DEVE 706','DEVE 708','RPW 401'])addCohort('summer-2027','SU-'+code.replaceAll(' ',''),[code],courses.get(code).major,courses.get(code).recommendedSemester,false);
  function occupants(termKey,code,group,componentType,part) {
    let count=roster.filter(r=>r.termKey===termKey&&r.group===group&&r.codes.includes(code)).length;
    if(termKey==='winter-2026'&&code==='CSEN 501'&&group==='CS-A5'&&part===0&&['lecture','tutorial'].includes(componentType))count--;
    return count;
  }
  let offeringIndex=0;
  for(const [key,plan] of offeringPlans) {
    const term=terms.get(plan.termKey),course=courses.get(plan.code),instructor=advisors[offeringIndex%5].fullName,slots=[];
    for(const {group} of plan.groups)for(const [componentType,hours] of [['lecture',course.lectureHours],['tutorial',course.tutorialHours],['lab',course.labHours]]) {
      for(let offset=0,part=0;offset<hours;offset+=2,part++) {
        const duration=Math.min(2,hours-offset),room=(componentType==='lab'?'D4.':'C3.')+String(offeringIndex%8+1).padStart(2,'0');
        const times=planner.reserve(plan.termKey,group,instructor,room,duration);
        const count=occupants(plan.termKey,plan.code,group,componentType,part);
        const maxCapacity=plan.termKey==='winter-2026'&&plan.code==='CSEN 301'&&group==='CS-G31'?3:30;
        slots.push({componentType,groupNumber:group,...times,room,instructor,maxCapacity,assignedStudentCount:count,remainingCapacity:maxCapacity-count});
      }
    }
    if(key==='winter-2026|CSEN 501') {
      const target=offerings.get('winter-2026|DMET 501').slots.find(slot=>slot.groupNumber==='CS-A5'&&slot.componentType==='lecture');
      slots.push({componentType:'lecture',groupNumber:'CS-A5-CONFLICT',day:target.day,startTime:target.startTime,endTime:target.endTime,room:'C3.91',instructor:'Rania Saleh (visiting lecturer)',maxCapacity:30,assignedStudentCount:1,remainingCapacity:29});
      slots.push({componentType:'tutorial',groupNumber:'CS-A5-ALT',...planner.reserve(plan.termKey,'CS-A5',instructor,'C3.90',2),room:'C3.90',instructor,maxCapacity:30,assignedStudentCount:1,remainingCapacity:29});
    }
    offerings.set(key,await ensure('CourseOffering',key,{course:course._id,term:term._id,academicYear:term.academicYear,season:term.season,assignedInstructors:[...new Set(slots.map(slot=>slot.instructor))],eligibleMajorGroups:plan.groups.map(g=>({major:g.major==='None'?'Both':g.major,semester:g.semester})),isPublished:plan.published,slots},{course:course._id,term:term._id}));
    offeringIndex++;
  }
  // All slot references below come from saved CourseOffering subdocuments.
  function slotsFor(termKey,codes,group) {
    return codes.flatMap(code=>{
      const offering=offerings.get(termKey+'|'+code);
      return offering.slots.filter(slot=>slot.groupNumber===group).map(slot=>({course:offering.course,courseOffering:offering._id,slotId:slot._id,componentType:slot.componentType,groupNumber:slot.groupNumber,day:slot.day,startTime:slot.startTime,endTime:slot.endTime,room:slot.room}));
    });
  }
  for(const termKey of ['winter-2025','winter-2026'])for(const group of normalGroups) {
    const major=group.startsWith('CS-')?'CS':'DMET',term=terms.get(termKey);
    templates.set(termKey+'|'+group,await ensure('ScheduleTemplate',termKey+'|'+group,{term:term._id,major,semester:3,studyGroup:group,courseIds:normalCodes.map(code=>courses.get(code)._id),courseCodes:normalCodes.map(code=>courses.get(code).code),slots:slotsFor(termKey,normalCodes,group),isPublished:true},{term:term._id,major,semester:3,studyGroup:group}));
  }
  const schedules=new Map();
  for(const item of roster) {
    const {user,kind,index,group,codes,termKey,status}=item,term=terms.get(termKey);
    let assignedSlots=slotsFor(termKey,codes,group);
    const databaseOffering=offerings.get('winter-2026|CSEN 501');
    if(kind==='advising'&&[0,2].includes(index)) {
      const component=index===0?'lecture':'tutorial',specialGroup=index===0?'CS-A5-CONFLICT':'CS-A5-ALT';
      const replacement=databaseOffering.slots.find(slot=>slot.groupNumber===specialGroup);
      if(!replacement)throw new Error('Missing planned alternate slot: '+specialGroup);
      const at=assignedSlots.findIndex(slot=>String(slot.course)===String(databaseOffering.course)&&slot.componentType===component);
      assignedSlots[at]={course:databaseOffering.course,courseOffering:databaseOffering._id,slotId:replacement._id,componentType:replacement.componentType,groupNumber:replacement.groupNumber,day:replacement.day,startTime:replacement.startTime,endTime:replacement.endTime,room:replacement.room};
    }
    const total=codes.reduce((sum,code)=>sum+courses.get(code).creditHours,0),extra=kind==='advising'&&[5,6].includes(index)?courses.get('DEVE 701').creditHours:0;
    const allowed=user.creditHourAllowance+extra;
    const data={student:user._id,term:term._id,scheduleType:kind==='advising'?'Advising':'Standard',status,version:status==='Reopened'?2:1,studyGroup:group,
      selectedCourses:codes.map(code=>{const c=courses.get(code);return {course:c._id,courseCode:c.code,courseName:c.name,creditHours:c.creditHours,isMandatory:c.courseType==='core'};}),
      assignedSlots,totalRegisteredHours:total,allowedCreditHours:allowed,extraCreditHours:extra,remainingCreditHours:allowed-total,
      validationIssues:kind==='advising'&&index===0?['Development conflict scenario: Database I lecture overlaps Introduction to Media Engineering.']:[],
      reopeningReason:status==='Reopened'?'Coordinator reopened the schedule after the student requested a group adjustment.':null,
      processedAt:status==='Processed'?(termKey==='winter-2025'?new Date('2025-10-01T08:00:00Z'):eventDate):null,processedBy:status==='Processed'?coordinator._id:null,
    };
    schedules.set(kind+'-'+index,await ensure('Schedule',termKey+'|'+kind+'-'+index,data,{student:user._id,term:term._id}));
  }
  for(const [i,user] of [...normals,...advising].entries()) {
    await ensure('StudentPreference','winter-2026|'+user.email,{student:user._id,term:current._id,preferredDays:i%2?['Sunday','Tuesday']:['Saturday','Monday'],avoidedDays:['Thursday'],preferredTimeRanges:[{startTime:'08:00',endTime:'14:00'}],avoidedTimeRanges:[{startTime:'16:00',endTime:'18:00'}],preferredGroups:[user.studyGroup],desiredDaysOff:['Thursday'],priorityRank:1+i%3,optionalNote:i%2?'Prefer morning classes to allow time for the commute.':'Prefer consecutive sessions with fewer gaps.'},{student:user._id,term:current._id});
  }
  const swapRows=[
    ['open',normals[0],schedules.get('normal-0'),current,'CS-G31',['CS-G32'],'Open',null,null],
    ['completed',normals[4],schedules.get('normal-4'),current,'CS-G31',['CS-G32'],'Completed',normals[5],'CS-G32'],
    ['withdrawn',normals[8],schedules.get('normal-8'),current,'CS-G31',['CS-G32'],'Withdrawn',null,null],
    ['expired',inactive[0],schedules.get('historical-0'),past,'CS-G31',['CS-G32'],'Expired',null,null],
  ];
  for(const [key,user,schedule,term,group,desired,status,responder,responderGroup] of swapRows)await ensure('SwapRequest',key,{requesterStudent:user._id,term:term._id,requesterGroup:group,requesterSchedule:schedule._id,requesterCourseCodes:schedule.selectedCourses.map(c=>c.courseCode),desiredGroups:desired,status,responderStudent:responder?responder._id:null,responderGroup,completedAt:status==='Completed'?eventDate:null,withdrawnAt:status==='Withdrawn'?eventDate:null});
  for(let i=1;i<=4;i++) {
    const user=advising[i],schedule=schedules.get('advising-'+i),offering=offerings.get('winter-2026|CSEN 501');
    const old=offering.slots.find(s=>s.groupNumber===user.studyGroup&&s.componentType==='tutorial');
    const approved=i===2?offering.slots.find(s=>s.groupNumber==='CS-A5-ALT'):null;
    const snapshot=slot=>({slotId:slot._id,day:slot.day,startTime:slot.startTime,endTime:slot.endTime,room:slot.room,groupNumber:slot.groupNumber});
    const status=['Pending','Approved','Rejected','Withdrawn'][i-1];
    await ensure('SlotChangeRequest','advising-'+i,{student:user._id,advisor:user.assignedAdvisor,term:current._id,schedule:schedule._id,course:offering.course,componentType:'tutorial',currentSlot:snapshot(old),...(approved?{approvedReplacementSlot:snapshot(approved)}:{}),preferenceNote:'Please move the tutorial to a later group to improve travel arrangements.',status,responseNote:status==='Approved'?'Replacement has space and no schedule clash.':status==='Rejected'?'Requested group is unsuitable for the remaining schedule.':'',resolvedBy:['Approved','Rejected'].includes(status)?user.assignedAdvisor:null,resolvedAt:['Approved','Rejected'].includes(status)?eventDate:null});
  }
  const extraRows=[
    [4,'Approved','Awaiting Payment Choice','None',false],
    [5,'Approved','Paid','Wallet',true],
    [6,'Approved','Deferred to Next Installment','Deferred Installment',true],
    [7,'Approved','Failed','Payment Gateway',false],
    [8,'Approved','Cancelled','Wallet',false],
    [9,'Approved','Refunded','Wallet',false],
    [10,'Pending','Awaiting Coordinator Approval','None',false],
    [11,'Rejected','Cancelled','None',false],
  ];
  const requests=new Map(),extraCourse=courses.get('DEVE 701');
  for(const [i,decision,settlementStatus,settlementOption,isHoursActivated] of extraRows) {
    const user=advising[i],cost=extraCourse.creditHours*800;
    requests.set(i,await ensure('ExtraHoursRequest','advising-'+i,{student:user._id,advisor:user.assignedAdvisor,term:current._id,requestedCourses:[{course:extraCourse._id,courseCode:extraCourse.code,courseName:extraCourse.name,creditHours:extraCourse.creditHours,isRepeated:false,pricePerHour:800,subtotal:cost}],totalRequestedHours:extraCourse.creditHours,totalCost:cost,coordinatorDecision:decision,coordinatorResponseNote:decision==='Rejected'?'Maintain the current course load until performance improves.':decision==='Approved'?'One additional elective is approved.':'',reviewedBy:decision==='Pending'?null:coordinator._id,reviewedAt:decision==='Pending'?null:eventDate,settlementStatus,settlementOption,isHoursActivated}));
  }
  for(const [key,i,recordType,status] of [['paid',5,'Payment Receipt','Completed'],['deferred',6,'Deferred-Payment Confirmation','Deferred'],['cancelled',8,'Charge Cancellation','Cancelled'],['original-refunded',9,'Payment Receipt','Refunded'],['refund',9,'Refund','Refunded']]) {
    const request=requests.get(i);
    await ensure('FinancialRecord',key,{student:request.student,request:request._id,amount:request.totalCost,recordType,settlementOption:request.settlementOption,transactionReference:'DEV-2026-'+key.toUpperCase(),deferredChargeReference:i===6?'DEV-INSTALLMENT-2027-SPRING':undefined,linkedInstallmentTerm:i===6?terms.get('spring-2027').name:undefined,status,paymentMethod:i===6?'University installment':'Development wallet',reversalReason:['Refunded','Cancelled'].includes(status)?'The approved extra course was withdrawn; no active credit remains.':null,reversedBy:['Refunded','Cancelled'].includes(status)?coordinator._id:null,reversedAt:['Refunded','Cancelled'].includes(status)?eventDate:null},{transactionReference:'DEV-2026-'+key.toUpperCase()});
  }
  for(const [i,user] of seniors.entries())await ensure('ExitExamRequest','senior-'+i,{student:user._id,advisor:user.assignedAdvisor,course:courses.get(exitCodes[i])._id,reasonWhyCannotBeRepeated:'This is the only outstanding core course and there is no published offering this term before the planned graduation review.',status:['Pending','Approved','Rejected'][i],coordinatorResponseNote:i===1?'Approved after transcript review.':i===2?'Further evidence of graduation eligibility is required.':'',reviewedBy:i?coordinator._id:null,reviewedAt:i?eventDate:null});
  const planRows=[[advising[11],'Private Draft'],[seniors[0],'Submitted'],[seniors[1],'Accepted'],[seniors[2],'Rejected']];
  for(const [i,[user,status]] of planRows.entries()) {
    const codes=i?[exitCodes[i-1]]:['DMET 601','DMET 603'];
    const term=i?current:terms.get('spring-2027');
    const planned=codes.map(code=>{const c=courses.get(code);return {course:c._id,courseCode:c.code,creditHours:c.creditHours,isExitExam:status==='Accepted'};});
    await ensure('GraduationPlan','plan-'+i,{student:user._id,advisor:user.assignedAdvisor,status,termsPlan:[{termSeason:term.season,academicYear:term.academicYear,courses:planned,totalCreditHours:planned.reduce((sum,c)=>sum+c.creditHours,0)}],coordinatorNote:status==='Accepted'?'The approved exit exam completes the outstanding requirement.':status==='Rejected'?'Provide the missing eligibility evidence before resubmitting.':'',submittedAt:status==='Private Draft'?null:eventDate,reviewedBy:['Accepted','Rejected'].includes(status)?coordinator._id:null,reviewedAt:['Accepted','Rejected'].includes(status)?eventDate:null});
  }
  for(let i=0;i<3;i++) {
    const user=advising[i+8];
    await ensure('MandatoryRemovalRequest','advising-'+(i+8),{student:user._id,advisor:user.assignedAdvisor,term:current._id,course:courses.get('CSEN 503')._id,reasonCategory:'Other',reasonDetails:'Medical accommodation requires a reduced compulsory course load this term.',status:['Pending','Approved','Rejected'][i],coordinatorResponseNote:i===1?'Removal approved; the schedule excludes this course.':i===2?'The submitted documents do not establish a need to remove this course.':'',reviewedBy:i?coordinator._id:null,reviewedAt:i?eventDate:null});
  }
  for(const item of roster) {
    const schedule=schedules.get(item.kind+'-'+item.index);
    const staff=item.kind==='advising'?advisors[item.index%5]:coordinator;
    const actions=['Schedule Created',...(schedule.status==='Processed'?['Schedule Processed']:schedule.status==='Ready for Student Review'?['Marked Ready for Student Review']:schedule.status==='Reopened'?['Schedule Reopened']:[])];
    for(const action of actions) {
      const actor=['Schedule Processed','Schedule Reopened'].includes(action)?coordinator:staff;
      await ensure('ActivityLog',item.termKey+'|'+item.user.email+'|'+action,{student:item.user._id,studentId:item.user.studentId,action,scheduleVersion:action==='Schedule Created'?1:schedule.version,staffMember:actor._id,staffFullName:actor.fullName,staffEmail:actor.email,staffRole:actor.role,reopeningReason:action==='Schedule Reopened'?schedule.reopeningReason:null,metadata:{dataset:'commandos-development-v1',scheduleId:String(schedule._id)},actionDate:item.termKey==='winter-2025'?new Date('2025-10-01T08:00:00Z'):eventDate});
    }
  }
  for(const [i,user] of [...normals,...advising,...seniors].entries()) {
    const type=user.role==='Normal Student'?'ScheduleProcessed':user.currentSemester===10?'GraduationPlan':'AdvisorAssignment';
    await ensure('Notification',user.email+'|welcome',{recipient:user._id,title:type==='ScheduleProcessed'?'Your schedule is available':type==='GraduationPlan'?'Graduation review is in progress':'Your academic advisor is assigned',message:type==='ScheduleProcessed'?'Your published standard schedule can now be reviewed.':type==='GraduationPlan'?'Review the outstanding course with your advisor.':'Contact your assigned advisor to review this term’s course plan.',type,isRead:i%3===0,link:''});
  }
  for(const [i,request] of requests)await ensure('Notification','extra-hours-'+i,{recipient:request.student,title:'Extra-hours request: '+request.settlementStatus,message:'Coordinator decision: '+request.coordinatorDecision+'. Settlement: '+request.settlementStatus+'.',type:['Paid','Refunded','Deferred to Next Installment'].includes(request.settlementStatus)?'Payment':'ExtraHours',isRead:false});
  return {courses,terms,offerings,templates,normals,advising,inactive,seniors,admin,coordinator,advisors,schedules,requests,now};
}
