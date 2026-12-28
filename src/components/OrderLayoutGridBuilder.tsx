import React, { useMemo, useState } from 'react';
import {
  LayoutGrid,
  Plus,
  Minus,
  GripVertical,
  Eye,
  EyeOff,
  RotateCcw,
  Maximize2,
  Minimize2,
  Columns,
  Rows,
  Sparkles,
  StretchHorizontal,
} from 'lucide-react';
import type { OrderLayoutBlock } from '../types/erp.ts';

interface Props {
  blocks: OrderLayoutBlock[];
  gridCols: number;
  gridRows: number;
  canWrite: boolean;
  saving: boolean;
  defaultBlocks: OrderLayoutBlock[];
  onChange: (nextBlocks: OrderLayoutBlock[], nextCols: number, nextRows: number) => void;
  onSave: () => void;
}

const DEFAULT_GRID_ASSIGNMENTS: Record<string, { row: number; col: number; colSpan: number }> = {
  private_note: { row: 1, col: 1, colSpan: 3 },
  order_items: { row: 2, col: 1, colSpan: 3 },
  order_status_history: { row: 3, col: 1, colSpan: 2 },
  customer_info: { row: 3, col: 3, colSpan: 1 },
  order_documents: { row: 4, col: 1, colSpan: 2 },
  payment_info: { row: 4, col: 3, colSpan: 1 },
  shipping_tracking: { row: 5, col: 1, colSpan: 2 },
  shipping_labels: { row: 5, col: 3, colSpan: 1 },
};

export function normalizeGridBlocks(
  blocks: OrderLayoutBlock[],
  cols: number,
  rows: number
): OrderLayoutBlock[] {
  const safeCols = Math.max(1, Math.min(6, cols || 3));
  const safeRows = Math.max(1, Math.min(12, rows || 5));

  return blocks.map((b, idx) => {
    const preset = DEFAULT_GRID_ASSIGNMENTS[b.key];
    let row =
      typeof b.row === 'number' && b.row >= 1
        ? b.row
        : preset?.row ?? Math.min(safeRows, Math.floor(idx / safeCols) + 1);
    let col =
      typeof b.col === 'number' && b.col >= 1
        ? b.col
        : preset?.col ?? ((idx % safeCols) + 1);
    let colSpan =
      typeof b.colSpan === 'number' && b.colSpan >= 1
        ? b.colSpan
        : preset?.colSpan ?? 1;

    if (row > safeRows) row = safeRows;
    if (col > safeCols) col = safeCols;
    if (col + colSpan - 1 > safeCols) {
      colSpan = Math.max(1, safeCols - col + 1);
    }

    const derivedZone: OrderLayoutBlock['zone'] =
      row === 1 && colSpan >= safeCols
        ? 'top'
        : row === safeRows && colSpan >= safeCols
          ? 'bottom'
          : col <= Math.ceil(safeCols / 2)
            ? 'left'
            : 'right';

    return {
      ...b,
      row,
      col,
      colSpan,
      rowSpan: b.rowSpan || 1,
      zone: derivedZone,
      order: row * 10 + col,
    };
  });
}

export const OrderLayoutGridBuilder: React.FC<Props> = ({
  blocks,
  gridCols,
  gridRows,
  canWrite,
  defaultBlocks,
  onChange,
}) => {
  const cols = Math.max(1, Math.min(6, gridCols || 3));
  const rows = Math.max(1, Math.min(12, gridRows || 5));
  const normalizedBlocks = useMemo(() => normalizeGridBlocks(blocks, cols, rows), [blocks, cols, rows]);

  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<string | null>(null);

  const visibleBlocks = normalizedBlocks.filter((b) => b.visible);
  const hiddenBlocks = normalizedBlocks.filter((b) => !b.visible);

  const updateGridDimensions = (nextCols: number, nextRows: number) => {
    const clampedCols = Math.max(1, Math.min(6, nextCols));
    const clampedRows = Math.max(1, Math.min(12, nextRows));
    const nextBlocks = normalizeGridBlocks(normalizedBlocks, clampedCols, clampedRows);
    onChange(nextBlocks, clampedCols, clampedRows);
  };

  const moveBlockToCell = (blockKey: string, targetRow: number, targetCol: number, forceFullWidth?: boolean) => {
    const nextBlocks = normalizedBlocks.map((b) => {
      if (b.key !== blockKey) return b;
      const finalCol = forceFullWidth ? 1 : targetCol;
      const clampedSpan = forceFullWidth
        ? cols
        : Math.min(b.colSpan || 1, Math.max(1, cols - finalCol + 1));
      return {
        ...b,
        visible: true,
        row: targetRow,
        col: finalCol,
        colSpan: clampedSpan,
        order: targetRow * 10 + finalCol,
      };
    });
    onChange(normalizeGridBlocks(nextBlocks, cols, rows), cols, rows);
  };

  const updateBlock = (blockKey: string, patch: Partial<OrderLayoutBlock>) => {
    const nextBlocks = normalizedBlocks.map((b) => (b.key === blockKey ? { ...b, ...patch } : b));
    onChange(normalizeGridBlocks(nextBlocks, cols, rows), cols, rows);
  };

  /**
   * Bascule un bloc en « 1 colonne en long (100% pleine largeur) » sur sa propre ligne
   * (ou le remet en 1 colonne simple). Si d'autres blocs partageaient la même ligne,
   * ils sont automatiquement décalés proprement sur la ligne suivante.
   */
  const toggleBlockFullWidth = (blockKey: string) => {
    const target = normalizedBlocks.find((b) => b.key === blockKey);
    if (!target) return;
    const targetRow = target.row || 1;
    const isCurrentlyFull = (target.col || 1) === 1 && (target.colSpan || 1) >= cols;

    if (isCurrentlyFull && cols > 1) {
      updateBlock(blockKey, { colSpan: 1 });
      return;
    }

    const otherVisibleSameRow = normalizedBlocks.filter(
      (b) => b.visible && b.key !== blockKey && (b.row || 1) === targetRow
    );

    if (otherVisibleSameRow.length === 0) {
      updateBlock(blockKey, { col: 1, colSpan: cols });
      return;
    }

    // Décaler les blocs situés sur les lignes > targetRow + placer les voisins de la même ligne sur targetRow + 1
    const nextRows = Math.min(12, Math.max(rows, Math.max(...normalizedBlocks.map((b) => b.row || 1)) + 1));
    const nextBlocks = normalizedBlocks.map((b) => {
      if (b.key === blockKey) {
        return { ...b, col: 1, colSpan: cols, row: targetRow };
      }
      const r = b.row || 1;
      if (r === targetRow && b.visible) {
        return { ...b, row: Math.min(12, targetRow + 1) };
      }
      if (r > targetRow) {
        return { ...b, row: Math.min(12, r + 1) };
      }
      return b;
    });

    onChange(normalizeGridBlocks(nextBlocks, cols, nextRows), cols, nextRows);
  };

  /**
   * Insère une nouvelle ligne vide pleine largeur (1 colonne en long) juste après `afterRow`
   * (ou tout en bas si `afterRow` n'est pas fourni), utilisable dans tous les modèles rapides.
   */
  const insertFullWidthRow = (afterRow?: number) => {
    if (rows >= 12) return;
    const targetInsert = afterRow ?? rows;
    const nextRows = Math.min(12, rows + 1);
    const nextBlocks = normalizedBlocks.map((b) => {
      const r = b.row || 1;
      if (r > targetInsert) {
        return { ...b, row: Math.min(12, r + 1) };
      }
      return b;
    });
    onChange(normalizeGridBlocks(nextBlocks, cols, nextRows), cols, nextRows);
  };

  const applyPreset = (preset: 'classic3' | 'twoCol' | 'mixedTwoAndFull' | 'singleCol' | 'fourCol') => {
    if (preset === 'classic3') {
      onChange(
        normalizeGridBlocks(
          defaultBlocks.map((b) => ({ ...b, row: undefined, col: undefined, colSpan: undefined, visible: true })),
          3,
          5
        ),
        3,
        5
      );
    } else if (preset === 'twoCol') {
      const next = normalizedBlocks.map((b, i) => ({
        ...b,
        visible: true,
        row: i === 0 ? 1 : Math.floor((i - 1) / 2) + 2,
        col: i === 0 ? 1 : ((i - 1) % 2) + 1,
        colSpan: i === 0 ? 2 : 1,
      }));
      onChange(normalizeGridBlocks(next, 2, 6), 2, 6);
    } else if (preset === 'mixedTwoAndFull') {
      // Alterne 1 colonne en long (100%) et 2 colonnes côte à côte sur la même page
      const slots: { row: number; col: number; colSpan: number }[] = [
        { row: 1, col: 1, colSpan: 2 }, // Ligne 1 : 1 colonne en long (100%)
        { row: 2, col: 1, colSpan: 1 }, // Ligne 2 : 2 colonnes (gauche)
        { row: 2, col: 2, colSpan: 1 }, // Ligne 2 : 2 colonnes (droite)
        { row: 3, col: 1, colSpan: 2 }, // Ligne 3 : 1 colonne en long (100%)
        { row: 4, col: 1, colSpan: 1 }, // Ligne 4 : 2 colonnes (gauche)
        { row: 4, col: 2, colSpan: 1 }, // Ligne 4 : 2 colonnes (droite)
        { row: 5, col: 1, colSpan: 2 }, // Ligne 5 : 1 colonne en long (100%)
        { row: 6, col: 1, colSpan: 2 }, // Ligne 6 : 1 colonne en long (100%)
      ];
      const next = normalizedBlocks.map((b, i) => {
        const slot = slots[i] || { row: Math.min(12, 6 + (i - slots.length + 1)), col: 1, colSpan: 2 };
        return {
          ...b,
          visible: true,
          row: slot.row,
          col: slot.col,
          colSpan: slot.colSpan,
        };
      });
      const maxR = Math.max(6, ...next.map((b) => b.row || 1));
      onChange(normalizeGridBlocks(next, 2, maxR), 2, maxR);
    } else if (preset === 'singleCol') {
      const next = normalizedBlocks.map((b, i) => ({
        ...b,
        visible: true,
        row: i + 1,
        col: 1,
        colSpan: 1,
      }));
      onChange(
        normalizeGridBlocks(next, 1, Math.max(5, normalizedBlocks.length)),
        1,
        Math.max(5, normalizedBlocks.length)
      );
    } else {
      const next = normalizedBlocks.map((b, i) => ({
        ...b,
        visible: true,
        row: i === 0 ? 1 : Math.floor((i - 1) / 4) + 2,
        col: i === 0 ? 1 : ((i - 1) % 4) + 1,
        colSpan: i === 0 ? 4 : 1,
      }));
      onChange(normalizeGridBlocks(next, 4, 4), 4, 4);
    }
  };

  const handleDropOnCell = (e: React.DragEvent, r: number, c: number, forceFullWidth?: boolean) => {
    e.preventDefault();
    const key = e.dataTransfer.getData('text/plain') || draggedKey;
    if (key) {
      moveBlockToCell(key, r, c, forceFullWidth);
    }
    setDraggedKey(null);
    setHoverCell(null);
  };

  const rowIndices = Array.from({ length: rows }, (_, i) => i + 1);
  const colIndices = Array.from({ length: cols }, (_, i) => i + 1);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
      {/* En-tête (bouton Enregistrer unifié dans le bandeau fixe du bas) */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-blue-700" />
            <span>Éditeur Visuel Glisser-Déposer — Mise en page Fiche Commande (Admin)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Combinez librement des lignes à plusieurs colonnes et des <strong>lignes en long (1 colonne 100 %)</strong> sur la même page, dans n’importe quel modèle rapide. Cliquez sur <strong>« En long (100%) »</strong> sur n’importe quel bloc ou insérez une ligne pleine largeur où vous le souhaitez.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canWrite || rows >= 12}
            onClick={() => insertFullWidthRow()}
            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Ajouter une nouvelle ligne en bas pour y déposer une section en pleine largeur (1 colonne en long)"
          >
            <StretchHorizontal className="w-3.5 h-3.5" />
            <span>+ Ligne 1 colonne en long</span>
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => applyPreset('classic3')}
            className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser</span>
          </button>
        </div>
      </div>

      {/* Contrôles Grille (Colonnes / Lignes / Presets) */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Columns className="w-4 h-4 text-blue-700" />
            <span className="text-xs font-semibold text-slate-700">Colonnes :</span>
            <div className="inline-flex items-center border border-slate-300 rounded-md bg-white overflow-hidden">
              <button
                type="button"
                disabled={!canWrite || cols <= 1}
                onClick={() => updateGridDimensions(cols - 1, rows)}
                className="px-2 py-1 hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                title="Retirer une colonne"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 py-1 text-xs font-bold font-mono text-slate-900 border-x border-slate-200">
                {cols}
              </span>
              <button
                type="button"
                disabled={!canWrite || cols >= 6}
                onClick={() => updateGridDimensions(cols + 1, rows)}
                className="px-2 py-1 hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                title="Ajouter une colonne"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Rows className="w-4 h-4 text-emerald-700" />
            <span className="text-xs font-semibold text-slate-700">Lignes :</span>
            <div className="inline-flex items-center border border-slate-300 rounded-md bg-white overflow-hidden">
              <button
                type="button"
                disabled={!canWrite || rows <= 1}
                onClick={() => updateGridDimensions(cols, rows - 1)}
                className="px-2 py-1 hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                title="Retirer une ligne"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="px-2.5 py-1 text-xs font-bold font-mono text-slate-900 border-x border-slate-200">
                {rows}
              </span>
              <button
                type="button"
                disabled={!canWrite || rows >= 12}
                onClick={() => updateGridDimensions(cols, rows + 1)}
                className="px-2 py-1 hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
                title="Ajouter une ligne"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 font-medium inline-flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Modèles rapides :
          </span>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => applyPreset('mixedTwoAndFull')}
            className="px-2 py-1 rounded bg-indigo-50 border border-indigo-300 hover:border-indigo-500 text-indigo-800 font-semibold cursor-pointer"
          >
            Mixte (2 cols + 1 col en long)
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => applyPreset('classic3')}
            className="px-2 py-1 rounded bg-white border border-slate-200 hover:border-blue-400 text-slate-700 font-medium cursor-pointer"
          >
            3 colonnes (2/3 + 1/3)
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => applyPreset('twoCol')}
            className="px-2 py-1 rounded bg-white border border-slate-200 hover:border-blue-400 text-slate-700 font-medium cursor-pointer"
          >
            2 colonnes 50/50
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => applyPreset('fourCol')}
            className="px-2 py-1 rounded bg-white border border-slate-200 hover:border-blue-400 text-slate-700 font-medium cursor-pointer"
          >
            4 colonnes compact
          </button>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => applyPreset('singleCol')}
            className="px-2 py-1 rounded bg-white border border-slate-200 hover:border-blue-400 text-slate-700 font-medium cursor-pointer"
          >
            1 colonne verticale
          </button>
        </div>
      </div>

      {/* Bloc quadrillé interactif Glisser-Déposer (lignes multi-colonnes + lignes 1 colonne en long) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Quadrillage actif : <strong className="text-slate-800">{cols} colonne(s) × {rows} ligne(s)</strong> — Glissez un bloc ou cliquez sur <strong>« En long (100%) »</strong> pour étendre une section sur toute la largeur de sa ligne.
          </span>
          <span>
            {visibleBlocks.length} section(s) affichée(s) · {hiddenBlocks.length} masquée(s)
          </span>
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="min-w-[640px] bg-slate-100/80 border-2 border-dashed border-slate-300 rounded-xl p-3 space-y-2.5">
            {rowIndices.map((r) => {
              const rowVisible = visibleBlocks.filter((b) => (b.row || 1) === r);
              const isFullWidthRow =
                cols > 1 &&
                rowVisible.length > 0 &&
                rowVisible.every((b) => (b.col || 1) === 1 && (b.colSpan || 1) >= cols);

              return (
                <div key={`builder-row-${r}`} className="space-y-1">
                  <div className="flex items-center justify-between px-1 text-[10px]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-600">Ligne {r}</span>
                      {isFullWidthRow ? (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold">
                          1 colonne en long (100 %)
                        </span>
                      ) : cols > 1 ? (
                        <span className="px-1.5 py-0.5 rounded bg-white text-slate-500 border border-slate-200 font-medium">
                          Grille {cols} colonnes
                        </span>
                      ) : null}
                    </div>
                    {canWrite && rows < 12 && (
                      <button
                        type="button"
                        onClick={() => insertFullWidthRow(r)}
                        className="text-[10px] font-semibold text-indigo-700 hover:text-indigo-900 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        title={`Insérer une nouvelle ligne juste sous la ligne ${r}`}
                      >
                        <Plus className="w-3 h-3" />
                        <span>Insérer une ligne en long dessous</span>
                      </button>
                    )}
                  </div>

                  {isFullWidthRow ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        const cid = `${r}-full`;
                        if (hoverCell !== cid) setHoverCell(cid);
                      }}
                      onDragLeave={() => {
                        if (hoverCell === `${r}-full`) setHoverCell(null);
                      }}
                      onDrop={(e) => handleDropOnCell(e, r, 1, true)}
                      className={`min-h-[104px] rounded-lg border-2 p-2.5 transition flex flex-col gap-2 ${
                        hoverCell === `${r}-full`
                          ? 'border-indigo-500 bg-indigo-50/90 ring-2 ring-indigo-200'
                          : 'border-indigo-300 bg-indigo-50/35 hover:border-indigo-400'
                      }`}
                    >
                      {rowVisible.map((block) => (
                        <div
                          key={block.key}
                          draggable={canWrite}
                          onDragStart={(e) => {
                            setDraggedKey(block.key);
                            e.dataTransfer.setData('text/plain', block.key);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDraggedKey(null);
                            setHoverCell(null);
                          }}
                          className={`rounded-md border p-2.5 bg-white shadow-sm space-y-2 transition ${
                            draggedKey === block.key
                              ? 'opacity-50 border-blue-400'
                              : 'border-indigo-200 hover:border-indigo-400'
                          } ${canWrite ? 'cursor-grab active:cursor-grabbing' : ''}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                                {block.key}
                              </span>
                              <input
                                type="text"
                                disabled={!canWrite}
                                value={block.label}
                                onChange={(e) => updateBlock(block.key, { label: e.target.value })}
                                className="flex-1 min-w-[160px] px-2 py-1 text-[11px] font-semibold text-slate-800 border border-slate-200 rounded bg-slate-50 focus:bg-white focus:border-blue-400 focus:outline-none"
                                title="Titre affiché sur la fiche commande"
                              />
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => toggleBlockFullWidth(block.key)}
                                className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                title="Repasser en multi-colonnes (1 col) sur cette ligne"
                              >
                                <Minimize2 className="w-3 h-3" />
                                <span>Passer en multi-colonnes</span>
                              </button>
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() => updateBlock(block.key, { visible: false })}
                                className="p-1 text-slate-400 hover:text-amber-600 rounded cursor-pointer"
                                title="Masquer cette section"
                              >
                                <EyeOff className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="grid gap-2.5"
                      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                    >
                      {colIndices.map((c) => {
                        const cellId = `${r}-${c}`;
                        const cellBlocks = visibleBlocks.filter((b) => (b.row || 1) === r && (b.col || 1) === c);
                        const coveredByPrevSpan = visibleBlocks.some(
                          (b) => (b.row || 1) === r && (b.col || 1) < c && (b.col || 1) + (b.colSpan || 1) - 1 >= c
                        );
                        const isHover = hoverCell === cellId;

                        return (
                          <div
                            key={cellId}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (hoverCell !== cellId) setHoverCell(cellId);
                            }}
                            onDragLeave={() => {
                              if (hoverCell === cellId) setHoverCell(null);
                            }}
                            onDrop={(e) => handleDropOnCell(e, r, c)}
                            className={`min-h-[116px] rounded-lg border-2 p-2 transition flex flex-col gap-2 ${
                              isHover
                                ? 'border-blue-500 bg-blue-50/80 ring-2 ring-blue-200'
                                : coveredByPrevSpan
                                  ? 'border-dashed border-blue-200 bg-blue-50/25'
                                  : 'border-dashed border-slate-300 bg-white/80 hover:border-slate-400'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                              <span>L{r} · C{c}</span>
                              {coveredByPrevSpan && cellBlocks.length === 0 && (
                                <span className="text-[9px] text-blue-500 font-sans font-semibold">← étendu</span>
                              )}
                            </div>

                            {cellBlocks.length === 0 && !coveredByPrevSpan && (
                              <div className="flex-1 flex items-center justify-center text-[10px] text-slate-400 text-center px-2">
                                Déposer une section ici
                              </div>
                            )}

                            {cellBlocks.map((block) => {
                              const maxSpan = Math.max(1, cols - c + 1);
                              const span = Math.min(block.colSpan || 1, maxSpan);
                              return (
                                <div
                                  key={block.key}
                                  draggable={canWrite}
                                  onDragStart={(e) => {
                                    setDraggedKey(block.key);
                                    e.dataTransfer.setData('text/plain', block.key);
                                    e.dataTransfer.effectAllowed = 'move';
                                  }}
                                  onDragEnd={() => {
                                    setDraggedKey(null);
                                    setHoverCell(null);
                                  }}
                                  className={`rounded-md border p-2.5 bg-white shadow-sm space-y-2 transition ${
                                    draggedKey === block.key
                                      ? 'opacity-50 border-blue-400'
                                      : 'border-slate-200 hover:border-blue-400'
                                  } ${canWrite ? 'cursor-grab active:cursor-grabbing' : ''}`}
                                >
                                  <div className="flex items-start justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 truncate">
                                        {block.key}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={!canWrite}
                                      onClick={() => updateBlock(block.key, { visible: false })}
                                      className="p-1 text-slate-400 hover:text-amber-600 rounded cursor-pointer"
                                      title="Masquer cette section"
                                    >
                                      <EyeOff className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  <input
                                    type="text"
                                    disabled={!canWrite}
                                    value={block.label}
                                    onChange={(e) => updateBlock(block.key, { label: e.target.value })}
                                    className="w-full px-2 py-1 text-[11px] font-semibold text-slate-800 border border-slate-200 rounded bg-slate-50 focus:bg-white focus:border-blue-400 focus:outline-none"
                                    title="Titre affiché sur la fiche commande"
                                  />

                                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-600">
                                    <span className="inline-flex items-center gap-1">
                                      <Maximize2 className="w-3 h-3 text-blue-600" />
                                      Largeur :
                                    </span>
                                    <div className="inline-flex flex-wrap items-center gap-0.5">
                                      {Array.from({ length: maxSpan }, (_, idx) => idx + 1).map((s) => (
                                        <button
                                          key={s}
                                          type="button"
                                          disabled={!canWrite}
                                          onClick={() => updateBlock(block.key, { colSpan: s })}
                                          className={`px-1.5 py-0.5 rounded font-mono font-bold cursor-pointer ${
                                            span === s
                                              ? 'bg-blue-700 text-white'
                                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                          }`}
                                          title={`Occuper ${s} colonne(s)`}
                                        >
                                          {s}c
                                        </button>
                                      ))}
                                      {cols > 1 && (
                                        <button
                                          type="button"
                                          disabled={!canWrite}
                                          onClick={() => toggleBlockFullWidth(block.key)}
                                          className="ml-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold cursor-pointer inline-flex items-center gap-0.5"
                                          title="Étendre ce bloc sur 1 colonne en long (100 % pleine largeur de la ligne)"
                                        >
                                          <StretchHorizontal className="w-2.5 h-2.5" />
                                          <span>En long</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sections masquées / palette réactivable */}
      {hiddenBlocks.length > 0 && (
        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 space-y-2">
          <div className="text-xs font-bold text-amber-900">
            Sections masquées ({hiddenBlocks.length}) — Glissez-les dans la grille ou cliquez sur l’œil pour les réafficher :
          </div>
          <div className="flex flex-wrap gap-2">
            {hiddenBlocks.map((block) => (
              <div
                key={block.key}
                draggable={canWrite}
                onDragStart={(e) => {
                  setDraggedKey(block.key);
                  e.dataTransfer.setData('text/plain', block.key);
                }}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-white border border-amber-300 text-xs text-slate-700 shadow-xs cursor-grab"
              >
                <GripVertical className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-medium">{block.label}</span>
                <button
                  type="button"
                  disabled={!canWrite}
                  onClick={() => updateBlock(block.key, { visible: true })}
                  className="p-0.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                  title="Réafficher"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Aperçu miniature du rendu réel de la page Détails Commande */}
      <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-2.5">
        <div className="text-xs font-bold text-slate-800">
          Aperçu en direct du rendu sur la page « Détails de commande » (Admin)
        </div>
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {rowIndices.map((r) => {
            const rowBlocks = visibleBlocks
              .filter((b) => (b.row || 1) === r)
              .sort((a, b) => (a.col || 1) - (b.col || 1));
            if (rowBlocks.length === 0) return null;
            return rowBlocks.map((b) => {
              const c = Math.min(b.col || 1, cols);
              const span = Math.min(b.colSpan || 1, cols - c + 1);
              const isFull = c === 1 && span >= cols && cols > 1;
              return (
                <div
                  key={`preview-${b.key}`}
                  style={{ gridColumn: `${c} / span ${span}`, gridRow: r }}
                  className={`rounded-md px-3 py-2 shadow-2xs border ${
                    isFull
                      ? 'bg-indigo-50/70 border-indigo-300'
                      : 'bg-white border-blue-200'
                  }`}
                >
                  <div className="text-[11px] font-bold text-slate-800 truncate">{b.label}</div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {isFull
                      ? `Ligne ${r} · 1 colonne en long (100 %)`
                      : `Ligne ${r} · Colonne ${c} (largeur ${span}/${cols})`}
                  </div>
                </div>
              );
            });
          })}
        </div>
      </div>
    </div>
  );
};
