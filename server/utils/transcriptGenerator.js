import PDFDocument from 'pdfkit';
import { groupTranscript } from './academicRecords.js';

export function transcriptFilename(data) {
  const id = String(data.student.studentId || data.student.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  return `transcript-${id}-${data.academicYear.replace('/', '-')}.pdf`;
}

export function generateTranscriptPdf(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42, info: { Title: `Academic transcript ${data.academicYear}`, Author: 'Commandos' } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const display = value => value == null || value === '' ? 'Not recorded' : String(value);
    function paragraph(text, bold = false) {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 13 : 10).fillColor('#24334c');
      const options = { width: doc.page.width - 84 };
      if (doc.y + doc.heightOfString(text, options) > doc.page.height - 42) doc.addPage();
      doc.text(text, options).moveDown(0.35);
    }
    try {
      doc.font('Helvetica-Bold').fontSize(22).fillColor('#182844').text('Academic transcript').moveDown(0.6);
      paragraph(`Academic year: ${data.academicYear}`, true);
      paragraph(`${display(data.student.fullName)} | ID: ${display(data.student.studentId)}`);
      paragraph(`Faculty: ${display(data.student.faculty)} | Major: ${display(data.student.major)}`);
      doc.moveDown(0.6);
      for (const group of groupTranscript(data.courses)) {
        if (doc.y > doc.page.height - 150) doc.addPage();
        doc.moveDown(0.6);
        paragraph(group.season, true);
        if (!group.courses.length) paragraph('No results recorded for this season.');
        for (const course of group.courses) {
          if (doc.y > doc.page.height - 110) { doc.addPage(); paragraph(`${group.season} (continued)`, true); }
          paragraph(`${display(course.courseCode)} - ${display(course.courseName)}`, true);
          paragraph(`Season: ${display(course.season)} | Grade: ${display(course.grade)} | Credit hours: ${display(course.creditHours)}`);
          paragraph(`Result: ${display(course.outcome)}`);
        }
      }
      if (!data.courses.length) paragraph('No stored results for this year.');
      doc.end();
    } catch (error) { doc.destroy(); reject(error); }
  });
}
