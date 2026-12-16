import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

export type SortDirection = 'asc' | 'desc';

export interface SortState<K extends string = string> {
  key: K;
  dir: SortDirection;
}

export function useTableSort<T, K extends string>(
  items: T[],
  accessors: Record<K, (item: T) => string | number | boolean | Date | null | undefined>,
  defaultSort?: SortState<K> | null
) {
  const [sort, setSort] = useState<SortState<K> | null>(defaultSort ?? null);

  const toggleSort = (key: K, forcedDir?: SortDirection) => {
    setSort((prev) => {
      if (forcedDir) return { key, dir: forcedDir };
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
    });
  };

  const sortedItems = useMemo(() => {
    if (!sort) return items;
    const getter = accessors[sort.key];
    if (!getter) return items;
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (va instanceof Date && vb instanceof Date) {
        return (va.getTime() - vb.getTime()) * mul;
      }
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * mul;
      }
      if (typeof va === 'boolean' && typeof vb === 'boolean') {
        return ((va ? 1 : 0) - (vb ? 1 : 0)) * mul;
      }
      const sa = String(va);
      const sb = String(vb);
      return sa.localeCompare(sb, 'fr', { numeric: true, sensitivity: 'base' }) * mul;
    });
  }, [items, sort, accessors]);

  return { sort, setSort, toggleSort, sortedItems };
}

interface SortableThProps<K extends string> {
  label: string;
  sortKey: K;
  sort: SortState<K> | null;
  onSort: (key: K, forcedDir?: SortDirection) => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export function SortableTh<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  align = 'left',
  className = '',
}: SortableThProps<K>) {
  const isActive = sort?.key === sortKey;
  const dir = isActive ? sort?.dir : null;
  const justifyClass =
    align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start';

  return (
    <th
      className={`px-3 py-2.5 select-none whitespace-nowrap ${
        align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
      } ${className}`}
    >
      <div className={`inline-flex items-center gap-1 ${justifyClass}`}>
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          title={`Trier par ${label} (croissant / décroissant)`}
          className={`inline-flex items-center gap-1 font-semibold hover:text-blue-700 transition-colors cursor-pointer ${
            isActive ? 'text-blue-700' : 'text-slate-600'
          }`}
        >
          <span>{label}</span>
          {!isActive && <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />}
        </button>
        <span className="inline-flex flex-col leading-none">
          <button
            type="button"
            onClick={() => onSort(sortKey, 'asc')}
            title={`Trier ${label} par ordre croissant`}
            className={`p-0 cursor-pointer transition-colors ${
              dir === 'asc' ? 'text-blue-700' : 'text-slate-300 hover:text-slate-600'
            }`}
          >
            <ArrowUp className="w-2.5 h-2.5 -mb-0.5" />
          </button>
          <button
            type="button"
            onClick={() => onSort(sortKey, 'desc')}
            title={`Trier ${label} par ordre décroissant`}
            className={`p-0 cursor-pointer transition-colors ${
              dir === 'desc' ? 'text-blue-700' : 'text-slate-300 hover:text-slate-600'
            }`}
          >
            <ArrowDown className="w-2.5 h-2.5 -mt-0.5" />
          </button>
        </span>
      </div>
    </th>
  );
}
