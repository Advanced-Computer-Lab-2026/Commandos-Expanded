import React from 'react';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const HOURS = [
  '08:00', '09:00', '10:00', '11:00', '12:00', '13:00',
  '14:00', '15:00', '16:00', '17:00', '18:00'
];

const TimetableGrid = ({ slots = [] }) => {
  // Helper to calculate position and height based on time
  const calculatePosition = (timeStr) => {
    const [hours, minutes] = timeStr.split(':').map(Number);
    const totalMinutes = hours * 60 + minutes;
    const startOfDay = 8 * 60; // Grid starts at 8 AM
    const minuteHeight = 1; // 1px per minute for precise placement

    return {
      top: (totalMinutes - startOfDay),
      height: 0 // Calculated based on duration
    };
  };

  const getSlotDuration = (start, end) => {
    const [sH, sM] = start.split(':').map(Number);
    const [eH, eM] = end.split(':').map(Number);
    return (eH * 60 + eM) - (sH * 60 + sM);
  };

  return (
    <div className="flex flex-col w-full bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      {/* Header: Days of the week */}
      <div className="grid grid-cols-6 bg-gray-50 border-b border-gray-200">
        <div className="p-3 border-r border-gray-200 text-center font-semibold text-gray-500 text-sm">Time</div>
        {DAYS.map(day => (
          <div key={day} className="p-3 text-center font-semibold text-gray-700 text-sm">
            {day}
          </div>
        ))}
      </div>

      {/* The Grid Area */}
      <div className="relative flex" style={{ height: `${10 * 60}px` }}>
        {/* Time Labels Column */}
        <div className="w-20 flex-shrink-0 bg-gray-50 border-r border-gray-200">
          {HOURS.map(hour => (
            <div key={hour} className="text-right pr-2 text-xs text-gray-400" style={{ height: '60px', lineHeight: '60px' }}>
              {hour}
            </div>
          ))}
        </div>

        {/* Slots Area */}
        <div className="flex-1 grid grid-cols-5 relative">
          {DAYS.map(day => (
            <div key={day} className="border-r border-gray-100 relative h-full">
              {/* Background Grid Lines */}
              {HOURS.map(hour => (
                <div key={hour} className="border-b border-gray-100" style={{ height: '60px' }} />
              ))}

              {/* Actual Schedule Slots */}
              {slots
                .filter(slot => slot.day === day)
                .map((slot, idx) => {
                  const pos = calculatePosition(slot.startTime);
                  const duration = getSlotDuration(slot.startTime, slot.endTime);

                  const colors = {
                    lecture: 'bg-blue-100 border-blue-400 text-blue-700',
                    tutorial: 'bg-green-100 border-green-400 text-green-700',
                    lab: 'bg-purple-100 border-purple-400 text-purple-700',
                  };

                  return (
                    <div
                      key={idx}
                      className={`absolute left-1 right-1 p-1 border-l-4 rounded shadow-sm text-xs overflow-hidden ${colors[slot.componentType] || 'bg-gray-100 border-gray-400'}`}
                      style={{
                        top: `${pos.top}px`,
                        height: `${duration}px`,
                      }}
                    >
                      <div className="font-bold truncate">{slot.courseCode || 'Course'}</div>
                      <div className="opacity-80 truncate">{slot.room}</div>
                      <div className="text-[10px] italic">{slot.startTime} - {slot.endTime}</div>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default TimetableGrid;