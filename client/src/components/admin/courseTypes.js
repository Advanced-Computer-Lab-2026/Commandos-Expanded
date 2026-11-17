// Course types are stored in lowercase; these are the labels people see.
export const courseTypes = [['core', 'Core'], ['elective', 'Elective'], ['huma', 'HUMA']];
export const courseTypeLabel = type => courseTypes.find(([value]) => value === type)?.[1] ?? type;
