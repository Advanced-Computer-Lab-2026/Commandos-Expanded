import bcrypt from 'bcryptjs';
import { DEVELOPMENT_PASSWORD } from './seedSupport.js';

// Only User documents belong in this fixture. All other model fixtures are empty.
export const staffAccounts = [
  { key:'administrator', fullName:'Mariam Saad', email:'dev.admin@guc.edu.eg', role:'Administrator' },
  { key:'coordinator', fullName:'Hassan Adel', email:'dev.coordinator@guc.edu.eg', role:'Coordinator' },
  ...['Nadia Salem','Kareem Mansour','Dina Farouk','Omar ElSayed','Salma Nabil'].map((fullName,i)=>({
    key:'advisor-'+i, fullName, email:'dev.advisor'+(i+1)+'@guc.edu.eg', role:'Advisor', isAdvisingActive:true,
  })),
  { key:'advisor-ahmed-samir', fullName:'Ahmed Samir', email:'dev.ahmed.samir@guc.edu.eg', isAdvisingActive:false },
];
export const studentGroups = [
  { kind:'normal', role:'Normal Student', semester:3, start:1,
    names:['Amira Hassan','Youssef Nader','Farida Adel','Mahmoud Tarek','Nour Hesham','Karim Fouad','Leila Sherif','Ahmed Zaki','Hana Wael','Mostafa Samir','Sara Nabil','Adam Khaled'] },
  { kind:'advising', role:'Advising Student', semester:5, start:13,
    names:['Maya Saleh','Omar Yassin','Malak Fathy','Ziad Emad','Reem Kamal','Seif Mostafa','Jana Ashraf','Ali Hatem','Lina Gamal','Tamer Hossam','Nadine Amr','Basel Nasser'] },
  { kind:'inactive', role:'Normal Student', semester:5, start:25, names:['Heba Essam','Rami Ayman'] },
  { kind:'senior', role:'Advising Student', semester:10, start:27, names:['Dalia Ibrahim','Fares Hussein','Rana Magdy'] },
];
export const studentEmail = name=>'dev.'+name.toLowerCase().replaceAll(' ','.')+'@student.guc.edu.eg';

export async function seedScenarios(models, writer) {
  const accountPassword=process.env.SEED_DEV_PASSWORD || DEVELOPMENT_PASSWORD;
  if(accountPassword.length<12)throw new Error('SEED_DEV_PASSWORD must have at least 12 characters.');
  const password=await bcrypt.hash(accountPassword,12);
  const staff=[];
  for(const {key,...fields} of staffAccounts)staff.push(await writer.ensure('User',key,{...fields,password},{email:fields.email}));
  const advisors=staff.filter(user=>user.role==='Advisor');
  const students=[];
  for(const group of studentGroups)for(const [i,fullName] of group.names.entries()) {
    const email=studentEmail(fullName), studentId='99-'+String(90000+group.start+i);
    const occupied=await models.User.findOne({studentId,email:{$ne:email}}).select('_id');
    if(occupied)throw new Error('Reserved development student ID is already used: '+studentId);
    const advising=group.role==='Advising Student', probation=group.kind==='advising'&&i<4;
    students.push(await writer.ensure('User',group.kind+'-'+i,{
      fullName,email,password,studentId,role:group.role,studentType:group.role,
      isActive:group.kind!=='inactive',faculty:'MET',major:group.kind==='senior'?(i===1?'DMET':'CS'):(i%2?'DMET':'CS'),
      currentSemester:group.semester,gpa:probation?3.8:1.8,
      academicStanding:probation?'Probation':'Good Academic Standing',consecutiveProbationCount:probation?(i<2?2:1):0,
      assignedAdvisor:advising&&!(group.kind==='advising'&&i===11)?advisors[i%3]._id:null,
      workflowStatus:'Not Started',blockingStep:'None',
      advisingReasons:advising?[probation?'Probation':'Transfer from another major/university']:[],
      creditHourAllowance:advising?18:34,walletBalance:2500,
      completedCourses:[],failedCourses:[],unattendedCourses:[],
    },{email}));
  }
  return {admin:staff[0],coordinator:staff[1],advisors,students};
}
