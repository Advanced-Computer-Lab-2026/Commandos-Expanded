import TableDetailRow from '../layout/TableDetailRow';
import { createContext, useContext } from 'react';

const HeaderContext = createContext(false);

/**
 * Table component used across the application for consistent table rendering.
 * Supports TableHead, TableRow, and TableCell sub-components.
 *
 * Usage:
 * <Table>
 *   <TableHead>
 *     <TableCell>Header 1</TableCell>
 *     <TableCell>Header 2</TableCell>
 *   </TableHead>
 *   <TableRow>
 *     <TableCell>Data 1</TableCell>
 *     <TableCell>Data 2</TableCell>
 *   </TableRow>
 * </Table>
 */

/* Named exports that the pages expect - all of these */
export const TableHead = ({ children }) => (
  <thead><HeaderContext.Provider value={true}>{children}</HeaderContext.Provider></thead>
);

export const TableRow = ({ children, ...props }) => {
  const header = useContext(HeaderContext);
  return header ? <tr {...props}>{children}</tr> : <TableDetailRow {...props}>{children}</TableDetailRow>;
};

export const TableCell = ({ children }) => (
  <td>{children}</td>
);

/* Also export Table as a named export for the import { Table } */
export const Table = ({ children }) => (
  <div className="table-scroll">
    <table>{children}</table>
  </div>
);
