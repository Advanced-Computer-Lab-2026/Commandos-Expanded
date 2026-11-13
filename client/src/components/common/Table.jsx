/**
 * Table component used across the application for consistent table rendering.
 * Supports TableHead, TableRow, and TableCell sub-components.
 *
 * Usage:
 * <Table>
 *   <TableHead>
 *     <TableRow>
 *       <th scope="col">Header 1</th>
 *       <th scope="col">Header 2</th>
 *     </TableRow>
 *   </TableHead>
 *   <tbody><TableRow>
 *     <TableCell>Data 1</TableCell>
 *     <TableCell>Data 2</TableCell>
 *   </TableRow></tbody>
 * </Table>
 */

/* Named exports that the pages expect - all of these */
export const TableHead = ({ children }) => (
  <thead>{children}</thead>
);

export const TableRow = ({ children }) => (
  <tr>{children}</tr>
);

export const TableCell = ({ children }) => (
  <td>{children}</td>
);

/* Also export Table as a named export for the import { Table } */
export const Table = ({ children }) => (
  <div className="table-scroll">
    <table>{children}</table>
  </div>
);
