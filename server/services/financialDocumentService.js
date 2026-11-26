import PDFDocument from 'pdfkit';

const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP' }).format(value);
export const financialDocumentFilename = data => `${data.paid ? 'payment-receipt' : 'deferred-payment-confirmation'}-${data.id}.pdf`;

export function createFinancialDocumentPdf(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 52, info: { Title: data.paid ? 'Payment Receipt' : 'Deferred-Payment Confirmation', Author: 'University Scheduling System' } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.fontSize(22).fillColor('#1d3557').text(data.paid ? 'Payment Receipt' : 'Deferred-Payment Confirmation');
    doc.moveDown().fontSize(11).fillColor('#26364d');
    doc.text(`Student: ${data.studentName}`);
    if (data.studentId) doc.text(`Student ID: ${data.studentId}`);
    doc.text(`Approved extra hours: ${data.courseHours ?? 'Not recorded'}`);
    doc.text(`Amount: ${money(data.amount)}`);
    doc.text(`Confirmation date: ${new Date(data.confirmationDate).toLocaleString('en-EG')}`);
    if (data.paid) {
      doc.text(`Payment method: ${data.paymentMethod}`);
      doc.text(`Transaction reference: ${data.transactionReference}`);
    } else {
      doc.text(`Related installment: ${data.installment}`);
      if (data.installmentReference) doc.text(`Installment reference: ${data.installmentReference}`);
      doc.text(`Amount due: ${money(data.amount)}`);
      doc.text(`Deferred charge reference: ${data.deferredChargeReference}`);
      doc.moveDown().fontSize(10).fillColor('#7a2e0e').text('This document confirms a deferred charge. It is not a payment receipt.');
    }
    doc.end();
  });
}
