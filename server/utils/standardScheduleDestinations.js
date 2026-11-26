import {sameOfferingGroup, sameTutorial, meetingsOverlap} from './offeringTracks.js';
const id=value=>String(value?._id??value??'');
export const registeredCourseCodes = schedule => [...new Set(schedule.selectedCourses.map(item=>item.courseCode || item.course?.code).filter(Boolean))].sort();
export const taughtCourseCodes = schedule => registeredCourseCodes({
  selectedCourses: schedule.selectedCourses.filter(item => !item.isBachelorProject),
});
export function standardScheduleDestinations(template, current) {
 const codes=[...new Set(template.courseCodes || [])].sort();
 const registered=taughtCourseCodes(current);
 if (!registered.length || codes.length!==registered.length || codes.some((code,index)=>code!==registered[index])) return [];
 const slots=template.slots || [];
 if(slots.some(slot=>!['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'].includes(slot.day) ||
   !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) ||
   slot.startTime>=slot.endTime || !slot.room?.trim())) return [];
 if(slots.some(slot=>!sameOfferingGroup(slot.groupNumber,template.studyGroup) ||
   !['lecture','tutorial','lab'].includes(slot.componentType) || !slot.groupNumber ||
   (slot.componentType!=='lecture' && !String(slot.tutorialNumber??'').trim()))) return [];
 const tutorials=[...new Set(slots.filter(slot=>slot.componentType!=='lecture').map(slot=>String(slot.tutorialNumber).trim()))];
 return (tutorials.length?tutorials:[null]).flatMap(tutorialNumber=>{
   if(sameOfferingGroup(current.studyGroup,template.studyGroup) &&
      (tutorialNumber===null || sameTutorial(current.tutorialNumber,tutorialNumber))) return [];
   const personal=slots.filter(slot=>slot.componentType==='lecture' || sameTutorial(slot.tutorialNumber,tutorialNumber));
   // Every component offered in the template must have a matching meeting for this track.
   if(slots.some(slot=>!personal.some(item=>id(item.course)===id(slot.course) && item.componentType===slot.componentType))) return [];
   if(personal.some((slot,index)=>personal.slice(index+1).some(other=>meetingsOverlap(slot,other)))) return [];
   const courses=(template.courseIds||[]).map((course,index)=>({course,courseCode:template.courseCodes[index] || course.code,courseName:course.name}));
   return [{_id:id(template)+'/'+(tutorialNumber??'lecture-only'),templateId:id(template),studyGroup:template.studyGroup,tutorialNumber,
     term:template.term,scheduleType:'Standard',status:'Published',
     selectedCourses:[...courses,...current.selectedCourses.filter(item=>item.isBachelorProject)],assignedSlots:personal}];
 });
}
