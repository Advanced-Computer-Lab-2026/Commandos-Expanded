import CourseOffering from '../models/CourseOffering.js';
const id=value=>String(value?._id??value??'');
// Old advising snapshots may lack labels which are still available on their referenced offering.
export async function hydrateScheduleNumbers(schedules) {
 const needed=schedules.flatMap(schedule=>(schedule.assignedSlots||[]).filter(slot=>!slot.groupNumber ||
   (['tutorial','lab'].includes(slot.componentType) && !slot.tutorialNumber)).map(slot=>id(slot.courseOffering))).filter(Boolean);
 const offerings=needed.length?await CourseOffering.find({_id:{$in:[...new Set(needed)]}}).select('term course slots._id slots.groupNumber slots.tutorialNumber').lean():[];
 const byId=new Map(offerings.map(offering=>[id(offering),offering]));
 for(const schedule of schedules) schedule.assignedSlots=(schedule.assignedSlots||[]).map(slot=>{
   const offering=byId.get(id(slot.courseOffering));
   const source=id(offering?.term)===id(schedule.term) && id(offering?.course)===id(slot.course)
     ? offering?.slots.find(item=>id(item)===id(slot.slotId)):null;
   return {...slot,groupNumber:slot.groupNumber||source?.groupNumber||null,
     tutorialNumber:slot.componentType==='lecture'?null:slot.tutorialNumber||source?.tutorialNumber||null};
 });
 for(const schedule of schedules){
   const numbers=[...new Set(schedule.assignedSlots.filter(slot=>slot.componentType!=='lecture' && slot.tutorialNumber).map(slot=>String(slot.tutorialNumber).trim()))];
   if(!schedule.tutorialNumber && numbers.length===1) schedule.tutorialNumber=numbers[0];
 }
 return schedules;
}
