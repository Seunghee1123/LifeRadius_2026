import { Coffee, Grid2X2, Hospital, LibraryBig, Pill, ShoppingCart, Store, TrainFront, Trees, type LucideIcon } from 'lucide-react';
import type { PlaceCategory } from './surroundings';

const placeIcons: Record<PlaceCategory, LucideIcon> = {
  all: Grid2X2,
  subway: TrainFront,
  convenience: Store,
  mart: ShoppingCart,
  hospital: Hospital,
  pharmacy: Pill,
  cafe: Coffee,
  park: Trees,
  library: LibraryBig,
};

export function PlaceIcon({ category, size = 16 }: { category: PlaceCategory; size?: number }) {
  const Icon = placeIcons[category];
  return <Icon className="lp-place-pictogram" size={size} strokeWidth={2} aria-hidden="true" focusable="false"/>;
}
