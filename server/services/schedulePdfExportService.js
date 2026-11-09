import PDFDocument from 'pdfkit';
import { ApiError } from '../utils/ApiError.js';

const components = ['lecture', 'tutorial', 'lab'];
const groupLabel = slot => `${slot.groupNumber || 'Not set'}${slot.componentType !== 'lecture' && slot.tutorialNumber ? ' / Tutorial ' + slot.tutorialNumber : ''}`;
const label = value => value ? value[0].toUpperCase() + value.slice(1) : 'Not set';
const escapeHtml = value => String(value ?? 'Not set').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

function requireProcessed(data) {
  if (data?.schedule?.status !== 'Processed') throw new ApiError(409, 'Only processed schedules can be exported.');
}

export function scheduleExportFilename(data) {
  const identifier = `${data.student.studentId || 'student'}-${data.term.name}`
    .replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 100);
  return `processed-schedule-${identifier}.pdf`;
}

export function createSchedulePdf(data) {
  requireProcessed(data);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Processed student schedule', Author: 'Commandos' } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      doc.font('Helvetica-Bold').fontSize(21).fillColor('#182844').text('Processed schedule');
      doc.moveDown(0.5).font('Helvetica').fontSize(11).fillColor('#24334c');
      doc.text(`${data.student.fullName} | Student ID: ${data.student.studentId || 'Not set'}`);
      doc.text(`Term: ${data.term.name} (${data.term.academicYear})`);
      doc.text(`Study group: ${data.schedule.studyGroup || 'Not set'} | Tutorial: ${data.schedule.tutorialNumber || 'Not set'} | Version: ${data.schedule.version}`);
      doc.text(`Registered courses: ${data.courses.length} | Total registered credit hours: ${data.totalRegisteredHours}`);
      doc.moveDown();
      if (!data.courses.length) doc.text('No courses are registered in this processed schedule.');
      for (const course of data.courses) {
        const tableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
        const widths = [56, 48, 57, 74, 66, tableWidth - 301];
        const headers = ['Component', 'Group', 'Day', 'Time', 'Room', 'Instructor'];
        const rows = components.flatMap(component => {
          const slots = data.slots.filter(slot => slot.courseId === course.id && slot.componentType === component);
          return slots.length ? slots.map(slot => [label(component), groupLabel(slot), slot.day, `${slot.startTime || '?'} - ${slot.endTime || '?'}`, slot.room, slot.instructor])
            : [[label(component), '', '', 'No assigned slot', '', '']];
        });
        const drawRow = (values, bold = false, shaded = false) => {
          doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
          const cells = values.map((value, index) => String(value ?? 'Not set'));
          const heights = cells.map((value, index) => doc.heightOfString(value, { width: widths[index] - 8 }));
          const rowHeight = Math.max(22, ...heights.map(height => height + 10));
          if (doc.y + rowHeight > doc.page.height - doc.page.margins.bottom) doc.addPage();
          const top = doc.y;
          if (shaded) doc.save().fillColor('#f0f3f8').rect(doc.page.margins.left, top, tableWidth, rowHeight).fill().restore();
          let x = doc.page.margins.left;
          cells.forEach((value, index) => {
            doc.rect(x, top, widths[index], rowHeight).strokeColor('#cccccc').lineWidth(0.5).stroke();
            doc.fillColor('#182844').text(value, x + 4, top + 5, { width: widths[index] - 8, height: rowHeight - 8 });
            x += widths[index];
          });
          doc.y = top + rowHeight;
        };
        if (doc.y > doc.page.height - doc.page.margins.bottom - 130) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(13).fillColor('#182844').text(`${course.courseCode} - ${course.courseName}`);
        doc.font('Helvetica').fontSize(10).text(`Credit hours: ${course.creditHours}`).moveDown(0.35);
        drawRow(headers, true, true);
        rows.forEach(row => drawRow(row));
        doc.moveDown(0.8);
      }
      doc.end();
    } catch (error) {
      doc.destroy();
      reject(error);
    }
  });
}

export function createSchedulePrintHtml(data) {
  requireProcessed(data);
  const coursesHtml = data.courses.map(course => {
    const rows = components.flatMap(component => {
      const slots = data.slots.filter(slot => slot.courseId === course.id && slot.componentType === component);
      if (!slots.length) return [`<tr><td>${label(component)}</td><td colspan="5">No assigned slot</td></tr>`];
      return slots.map(slot => `<tr><td>${label(component)}</td><td>${escapeHtml(groupLabel(slot))}</td><td>${escapeHtml(slot.day)}</td><td>${escapeHtml(slot.startTime)} - ${escapeHtml(slot.endTime)}</td><td>${escapeHtml(slot.room)}</td><td>${escapeHtml(slot.instructor)}</td></tr>`);
    }).join('');
    return `<section><h2>${escapeHtml(course.courseCode)} - ${escapeHtml(course.courseName)}</h2><p>Credit hours: ${course.creditHours}</p><table><thead><tr><th>Component</th><th>Group</th><th>Day</th><th>Time</th><th>Room</th><th>Instructor</th></tr></thead><tbody>${rows}</tbody></table></section>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Processed schedule</title><style>
    @page { size: A4; margin: 15mm; } body { font: 12px/1.5 Arial, sans-serif; color: #182844; margin: 20px; }
    h1 { font-size: 24px; } h2 { font-size: 16px; margin-bottom: 6px; break-after: avoid; }
    p { margin: 5px 0; } section { margin-top: 22px; } table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { padding: 7px; border: 1px solid #ccc; text-align: left; overflow-wrap: anywhere; } th { background: #f0f3f8; }
    thead { display: table-header-group; } tr { break-inside: avoid; } @media print { body { margin: 0; } }
    </style></head><body><h1>Processed schedule</h1>
    <p>${escapeHtml(data.student.fullName)} | Student ID: ${escapeHtml(data.student.studentId)}</p>
    <p>Term: ${escapeHtml(data.term.name)} (${escapeHtml(data.term.academicYear)})</p>
    <p>Study group: ${escapeHtml(data.schedule.studyGroup)} | Version: ${data.schedule.version}</p>
    <p><strong>Registered courses: ${data.courses.length} | Total registered credit hours: ${data.totalRegisteredHours}</strong></p>
    ${coursesHtml || '<p>No courses are registered in this processed schedule.</p>'}</body></html>`;
}
