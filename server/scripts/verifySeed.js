import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export function collectReferences(schema, document, prefix = '') {
  const references=[];
  const get=(object,path)=>path.split('.').reduce((value,key)=>value?.[key],object);
  schema.eachPath((path,type)=>{
    const value=get(document,path),full=prefix+path;
    if(value==null)return;
    if(type.schema) {
      const children=Array.isArray(value)?value:[value];
      for(const [i,child] of children.entries())references.push(...collectReferences(type.schema,child,full+(Array.isArray(value)?'['+i+'].':'.')));
    } else {
      const ref=type.options?.ref || type.$embeddedSchemaType?.options?.ref || type.caster?.options?.ref;
      if(ref)for(const id of (Array.isArray(value)?value:[value]))if(id!=null)references.push({path:full,model:ref,id:String(id)});
    }
  });
  return references;
}
const equalId=(a,b)=>String(a)===String(b);
const sameSet=(a,b)=>JSON.stringify(a.map(String).sort())===JSON.stringify(b.map(String).sort());
const sum=(values)=>values.reduce((a,b)=>a+b,0);
function overlaps(a,b) { return a.day===b.day&&a.startTime<b.endTime&&b.startTime<a.endTime; }
function hours(slot) {
  const minutes=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
  return (minutes(slot.endTime)-minutes(slot.startTime))/60;
}
export async function verifySeed(models, stats) {
  const all={}, seeded={};
  for(const [name,Model] of Object.entries(models)) {
    all[name]=await Model.find().lean();
    const ids=new Set(stats[name].ids);
    seeded[name]=all[name].filter(doc=>ids.has(String(doc._id)));
    assert.equal(seeded[name].length,ids.size,name+': missing planned seed records.');
    for(const doc of seeded[name])await new Model(doc).validate();
  }
  const maps=Object.fromEntries(Object.entries(all).map(([name,docs])=>[name,new Map(docs.map(doc=>[String(doc._id),doc]))]));
  let references=0;
  // Audit every document in the app's model collections, not just the fixture.
  for(const [name,documents] of Object.entries(all))for(const doc of documents)for(const ref of collectReferences(models[name].schema,doc)) {
    assert.ok(maps[ref.model]?.has(ref.id),name+'.'+ref.path+' has a dangling '+ref.model+' reference.');
    references++;
  }
  const get=(name,id)=>maps[name].get(String(id));
  for(const c of seeded.Course) {
    assert.equal(c.totalHours,c.lectureHours+c.tutorialHours+c.labHours,c.code+': incorrect contact hours.');
    assert.ok(c.creditHours>0);
    assert.ok(sameSet(c.prerequisiteCodes,c.prerequisites.map(id=>get('Course',id).code)),c.code+': stale prerequisite cache.');
    const visiting=new Set(),visited=new Set();
    function walk(id) {
      assert.ok(!visiting.has(String(id)),c.code+': prerequisite cycle.');
      if(visited.has(String(id)))return;
      visiting.add(String(id));
      for(const p of get('Course',id).prerequisites)walk(p);
      visiting.delete(String(id));visited.add(String(id));
    }
    walk(c._id);
  }
  const seats=new Map(),slotsById=new Map();
  for(const offering of all.CourseOffering)for(const slot of offering.slots)slotsById.set(String(slot._id),{slot,offering});
  function checkSlot(snapshot,course,term) {
    const entry=slotsById.get(String(snapshot.slotId));
    assert.ok(entry,'Missing CourseOffering slot subdocument.');
    assert.ok(equalId(entry.offering.course,course),'Slot points to a different course.');
    if(term)assert.ok(equalId(entry.offering.term,term),'Slot points to a different term.');
    if(snapshot.courseOffering)assert.ok(equalId(entry.offering._id,snapshot.courseOffering),'Incorrect offering reference.');
    for(const key of ['day','startTime','endTime','room','groupNumber','componentType'])if(snapshot[key]!=null)assert.equal(snapshot[key],entry.slot[key],'Stale slot snapshot: '+key);
    return entry;
  }
  let intentionalConflicts=0;
  for(const schedule of all.Schedule)for(const slot of schedule.assignedSlots)seats.set(String(slot.slotId),(seats.get(String(slot.slotId))||0)+1);
  for(const schedule of seeded.Schedule) {
    const student=get('User',schedule.student);
    assert.equal(schedule.totalRegisteredHours,sum(schedule.selectedCourses.map(c=>c.creditHours)));
    assert.equal(schedule.remainingCreditHours,schedule.allowedCreditHours-schedule.totalRegisteredHours);
    assert.ok(schedule.remainingCreditHours>=0,'Seed schedule exceeds activated allowance.');
    assert.equal(schedule.allowedCreditHours,student.creditHourAllowance+schedule.extraCreditHours);
    for(const selected of schedule.selectedCourses) {
      const course=get('Course',selected.course);
      assert.equal(selected.courseCode,course.code);
      assert.equal(selected.creditHours,course.creditHours);
      for(const prereq of course.prerequisites)assert.ok(student.completedCourses.some(c=>equalId(c.course,prereq)),student.fullName+': unmet prerequisite for '+course.code);
      for(const [component,expected] of [['lecture',course.lectureHours],['tutorial',course.tutorialHours],['lab',course.labHours]]) {
        const slots=schedule.assignedSlots.filter(s=>equalId(s.course,course._id)&&s.componentType===component);
        assert.equal(sum(slots.map(hours)),expected,student.fullName+': incomplete '+component+' coverage for '+course.code);
      }
    }
    for(const slot of schedule.assignedSlots) {
      assert.ok(schedule.selectedCourses.some(c=>equalId(c.course,slot.course)));
      checkSlot(slot,slot.course,schedule.term);
    }
    let conflict=false;
    for(let i=0;i<schedule.assignedSlots.length;i++)for(let j=i+1;j<schedule.assignedSlots.length;j++)if(overlaps(schedule.assignedSlots[i],schedule.assignedSlots[j]))conflict=true;
    if(conflict) {
      assert.equal(schedule.status,'Draft','Non-draft timetable conflict.');
      assert.ok(schedule.validationIssues.some(x=>x.includes('Development conflict scenario')));
      intentionalConflicts++;
    } else assert.ok(!schedule.validationIssues.some(x=>x.includes('Development conflict scenario')),'Conflict label without an actual conflict.');
    if(schedule.scheduleType==='Standard') {
      const template=all.ScheduleTemplate.find(t=>equalId(t.term,schedule.term)&&t.studyGroup===schedule.studyGroup&&t.major===student.major);
      assert.ok(template?.isPublished);
      assert.ok(sameSet(template.courseIds,schedule.selectedCourses.map(c=>c.course)));
      assert.ok(sameSet(template.slots.map(s=>s.slotId),schedule.assignedSlots.map(s=>s.slotId)));
    }
    if(schedule.status==='Processed')assert.ok(schedule.processedAt&&schedule.processedBy);
  }
  assert.equal(intentionalConflicts,1,'Expected exactly one explicitly marked draft conflict.');
  const resourceSlots=[];
  for(const offering of seeded.CourseOffering) {
    const term=get('AcademicTerm',offering.term),course=get('Course',offering.course);
    assert.equal(offering.academicYear,term.academicYear);assert.equal(offering.season,term.season);
    assert.ok(course.offeringSeason==='All'||course.offeringSeason===term.season||(course.offeringSeason==='Both'&&['Winter','Spring'].includes(term.season)));
    for(const slot of offering.slots) {
      assert.ok(hours(slot)>0&&slot.startTime>='08:00'&&slot.endTime<='18:00');
      assert.equal(slot.assignedStudentCount,seats.get(String(slot._id))||0,'Incorrect slot occupancy.');
      assert.equal(slot.remainingCapacity,slot.maxCapacity-slot.assignedStudentCount);
      assert.ok(slot.remainingCapacity>=0);
      assert.ok(offering.assignedInstructors.includes(slot.instructor));
      resourceSlots.push({term:offering.term,...slot});
    }
  }
  for(let i=0;i<resourceSlots.length;i++)for(let j=i+1;j<resourceSlots.length;j++) {
    const a=resourceSlots[i],b=resourceSlots[j];
    if(equalId(a.term,b.term)&&overlaps(a,b)) {
      assert.notEqual(a.room,b.room,'Room double booking.');
      assert.notEqual(a.instructor,b.instructor,'Instructor double booking.');
    }
  }
  for(const template of seeded.ScheduleTemplate) {
    assert.ok(sameSet(template.courseCodes,template.courseIds.map(id=>get('Course',id).code)));
    for(const slot of template.slots)checkSlot(slot,slot.course,template.term);
  }
  for(const user of seeded.User) {
    assert.match(user.password,/^\$2[aby]\$/,'Password must be a bcrypt hash.');
    for(const c of user.completedCourses) {
      const course=get('Course',c.course);
      assert.equal(c.courseCode,course.code);assert.equal(c.creditHours,course.creditHours);
    }
    if(user.assignedAdvisor)assert.equal(get('User',user.assignedAdvisor).role,'Advisor');
    if(user.studentType)assert.equal(user.studentType,user.role);
    assert.equal(user.academicStanding,user.gpa>=3.7?'Probation':'Good Academic Standing');
  }
  for(const request of seeded.SwapRequest) {
    const schedule=get('Schedule',request.requesterSchedule),term=get('AcademicTerm',request.term);
    assert.ok(equalId(schedule.student,request.requesterStudent)&&equalId(schedule.term,request.term));
    assert.equal(schedule.status,'Processed');
    assert.ok(sameSet(request.requesterCourseCodes,schedule.selectedCourses.map(c=>c.courseCode)));
    if(request.status==='Completed') {
      const responder=all.Schedule.find(s=>equalId(s.student,request.responderStudent)&&equalId(s.term,request.term));
      assert.ok(responder);
      assert.equal(schedule.studyGroup,request.responderGroup);
      assert.equal(responder.studyGroup,request.requesterGroup);
      assert.ok(sameSet(responder.selectedCourses.map(c=>c.courseCode),request.requesterCourseCodes));
    } else assert.equal(schedule.studyGroup,request.requesterGroup);
    if(request.status==='Open')assert.ok(new Date(term.normalStudentSwapDeadline)>=new Date(),'Open swap is past its deadline.');
    if(request.status==='Expired')assert.ok(new Date(term.normalStudentSwapDeadline)<new Date(),'Expired swap has an open deadline.');
    const student=get('User',request.requesterStudent);
    for(const group of request.desiredGroups) {
      const template=all.ScheduleTemplate.find(t=>equalId(t.term,request.term)&&t.studyGroup===group&&t.major===student.major);
      assert.ok(template?.isPublished&&sameSet(template.courseCodes,request.requesterCourseCodes));
    }
  }
  for(const request of seeded.SlotChangeRequest) {
    checkSlot(request.currentSlot,request.course,request.term);
    const schedule=get('Schedule',request.schedule);
    assert.ok(equalId(schedule.student,request.student)&&equalId(schedule.term,request.term));
    if(request.status==='Approved') {
      checkSlot(request.approvedReplacementSlot,request.course,request.term);
      assert.ok(schedule.assignedSlots.some(s=>equalId(s.slotId,request.approvedReplacementSlot.slotId)));
      assert.ok(request.resolvedBy&&request.resolvedAt);
    } else assert.ok(schedule.assignedSlots.some(s=>equalId(s.slotId,request.currentSlot.slotId)));
  }
  for(const request of seeded.ExtraHoursRequest) {
    assert.equal(request.totalRequestedHours,sum(request.requestedCourses.map(c=>c.creditHours)));
    assert.equal(request.totalCost,sum(request.requestedCourses.map(c=>c.subtotal)));
    for(const c of request.requestedCourses) {
      assert.equal(c.courseCode,get('Course',c.course).code);
      assert.equal(c.creditHours,get('Course',c.course).creditHours);
      assert.equal(c.pricePerHour,c.isRepeated?1000:800);assert.equal(c.subtotal,c.creditHours*c.pricePerHour);
    }
    assert.equal(request.isHoursActivated,request.coordinatorDecision==='Approved'&&['Paid','Deferred to Next Installment'].includes(request.settlementStatus));
    const schedule=all.Schedule.find(s=>equalId(s.student,request.student)&&equalId(s.term,request.term));
    assert.ok(schedule);
    assert.equal(schedule.extraCreditHours,request.isHoursActivated?request.totalRequestedHours:0);
    for(const c of request.requestedCourses)assert.equal(schedule.selectedCourses.some(s=>equalId(s.course,c.course)),request.isHoursActivated);
  }
  for(const record of seeded.FinancialRecord) {
    const request=get('ExtraHoursRequest',record.request);
    assert.ok(equalId(record.student,request.student));
    assert.equal(record.amount,request.totalCost);assert.equal(record.settlementOption,request.settlementOption);
    if(record.recordType==='Refund')assert.equal(request.settlementStatus,'Refunded');
    if(record.recordType==='Deferred-Payment Confirmation')assert.equal(request.settlementStatus,'Deferred to Next Installment');
  }
  for(const plan of seeded.GraduationPlan)for(const term of plan.termsPlan) {
    assert.equal(term.totalCreditHours,sum(term.courses.map(c=>c.creditHours)));
    for(const c of term.courses) {
      assert.equal(c.courseCode,get('Course',c.course).code);
      if(c.isExitExam)assert.ok(all.ExitExamRequest.some(r=>equalId(r.student,plan.student)&&equalId(r.course,c.course)&&r.status==='Approved'));
    }
  }
  for(const request of seeded.MandatoryRemovalRequest) {
    const schedule=all.Schedule.find(s=>equalId(s.student,request.student)&&equalId(s.term,request.term));
    assert.ok(schedule);
    assert.equal(schedule.selectedCourses.some(c=>equalId(c.course,request.course)),request.status!=='Approved');
  }
  for(const log of seeded.ActivityLog) {
    const student=get('User',log.student),staff=get('User',log.staffMember);
    assert.equal(log.studentId,student.studentId);
    assert.equal(log.staffFullName,staff.fullName);assert.equal(log.staffEmail,staff.email);assert.equal(log.staffRole,staff.role);
    assert.ok(get('Schedule',log.metadata.scheduleId),'Activity metadata points to a missing schedule.');
  }
  const examples={
    prerequisite:await models.Course.findOne({code:'CSEN 301'}).populate('prerequisites','code name').lean(),
    offering:await models.CourseOffering.findById(stats.CourseOffering.ids[0]).populate('course','code name').populate('term','name').lean(),
    schedule:await models.Schedule.findById(stats.Schedule.ids[0]).populate('student','fullName').populate('assignedSlots.courseOffering','course term').lean(),
  };
  assert.ok(examples.prerequisite?.prerequisites.length&&examples.offering?.course&&examples.offering?.term&&examples.schedule?.student,'populate() verification failed.');
  const counts=Object.entries(models).map(([name,model])=>({model:name,collection:model.collection.name,inserted:stats[name].inserted,reused:stats[name].reused,seedDocuments:seeded[name].length,total:all[name].length}));
  const fingerprints=Object.fromEntries(Object.entries(all).map(([name,docs])=>[name,createHash('sha256').update(JSON.stringify(docs.sort((a,b)=>String(a._id).localeCompare(String(b._id))))).digest('hex')]));
  return {counts,checks:{schemaValidation:true,allReferences:true,referenceCount:references,prerequisiteDAG:true,slotMembership:true,slotOccupancy:true,roomAndInstructorConflicts:0,intentionalDraftConflicts:intentionalConflicts,creditTotals:true,paymentConsistency:true,populate:true},fingerprints};
}
