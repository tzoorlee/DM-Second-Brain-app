import type { PlacedLabel } from './labels';

interface LeadsProps {
  places: { id: string; x: number; y: number }[];
  placed: Map<string, PlacedLabel>;
  sheet: { w: number; h: number };
}

// The lines from the names moved far aside to their places
export default function Leads({ places, placed, sheet }: LeadsProps) {
  const lines = places.flatMap(({ id, x, y }) => {
    const lead = placed.get(id)?.lead;
    return lead ? [{ id, x: (x / 100) * sheet.w, y: (y / 100) * sheet.h, lead }] : [];
  });
  if (!lines.length) return null;
  return (
    <svg className="atlas-leads" width={sheet.w} height={sheet.h} aria-hidden="true">
      {lines.map(({ id, x, y, lead: [x1, y1, x2, y2] }) => (
        <g key={id}>
          <line x1={x + x1} y1={y + y1} x2={x + x2} y2={y + y2} />
          <circle cx={x + x1} cy={y + y1} r={3} />
        </g>
      ))}
    </svg>
  );
}
