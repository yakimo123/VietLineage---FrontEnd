import type { ReactNode } from 'react';

/** A platform list as a plain table with a hidden caption for screen readers. */
export function Table({
  caption,
  head,
  children,
}: {
  caption: string;
  head: string[];
  children: ReactNode;
}) {
  return (
    <div className="api-platform-table-scroll">
      <table className="api-platform-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((item) => (
              <th key={item} scope="col">
                {item}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
