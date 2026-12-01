import snapshot from './snapshot/ui_payload.json' with { type: 'json' };
import type { ZoningType } from './preference-settings.ts';
import librarySnapshot from './snapshot/libraries.json' with { type: 'json' };

import fitnessCountSnapshot from './snapshot/fitness_counts.json' with { type: 'json' };
import fitnessFacilitySnapshot from './snapshot/fitness_facilities.json' with { type: 'json' };

export interface Percentile {
  top_pct: number;
  reference_n: number;
  better_count: number;
  tie_count: number;
  higher_is_better: boolean;
  reference: string;
  method: string;
}

export interface CardMiddle {
  middle_code: string;
  middle_name: string;
  mer_cnt_sum: number;
  fran_cnt_sum: number;
  stop_cnt_sum: number;
  close_cnt_sum: number;
  source_rows: number;
  status: string;
}

type CardRecords = Partial<Record<string, CardMiddle>>;

interface Observation<T> {
  display_kind: string;
  value: T;
}

interface Sourced {
  label: string;
  source_ids: string[];
}

export interface Dong {
  district: string;
  dong: string;
  climate_emd_code: string;
  card_admin_code: string;
  metrics: {
    commute: Observation<null> & {
      unit: string;
      status: string;
      required: string[];
      destination: {
        name: string;
        address: string;
        lat: number;
        lon: number;
        departure_policy: string;
        time_specific_routes_verified: boolean;
        address_source: string;
      };
    };
    park: Observation<number> & Sourced & {
      unit: string;
      reference_year: string;
      percentile: Percentile;
      selected_park_land_pct: number;
      mapped_created_green_pct: number;
      access_distance_m: number | null;
      access_status: string;
    };
    culture: Observation<null> & Sourced & {
      unit: string;
      status: string;
      target_types: string[];
      verified_small_library_n: number;
      verified_subset_total: number;
      card_middle_reference: CardRecords;
      fitness_coordinates_ready: boolean;
      fitness_inventory_file: string;
    };
    energy: Observation<number | null> & Sourced & {
      unit: string;
      area_assumption_m2: number;
      usage_month: string;
      tariff: string;
      matched_building_n: number;
      status: string;
      actual_household_bill: boolean;
      frame_complete_for_dong: boolean;
      historical_spatial_query_complete: boolean;
      eligible_frame_position_n: number | null;
    };
    heat: Observation<number> & Sourced & {
      unit: string;
      denominator: string;
      evaluation_year: string | null;
      retrieved_on: string;
      percentile: Percentile;
      regional_cooling: {
        annual_won: number;
        won_per_land100m2_year: number;
        won_per_land100m2_month_average: number;
        source_year: string;
        source_id: string;
        personal_savings: boolean;
      };
    };
    neighborhood: Observation<null> & Sourced & {
      status: string;
      residential_zoning_observed: boolean;
      commercial_zoning_observed: boolean;
      residential_zone_land_pct: number;
      commercial_zone_land_pct: number;
      entertainment_record_status: string;
      card_month: string;
      card_scope: string;
      card_middle: CardRecords;
      zoning_reference_date: string;
      count_definition_confirmed: boolean;
      block_geometry_connected: boolean;
      money_or_percentile: boolean;
      residential_dominance: null;
      commercial_area_formed: null;
      entertainment_concentration: null;
    };
  };
}

export function zoningShare(neighborhood: Dong['metrics']['neighborhood'] | undefined, zone: ZoningType) {
  if (!neighborhood) return null;
  const observed = zone === 'residential' ? neighborhood.residential_zoning_observed : neighborhood.commercial_zoning_observed;
  const value = zone === 'residential' ? neighborhood.residential_zone_land_pct : neighborhood.commercial_zone_land_pct;
  return observed && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

export interface Library {
  id: string;
  name: string;
  district: string;
  dong: string;
  climate_emd_code: string;
  lat: number;
  lon: number;
  source_id: string;
  scope: string;
}

export interface FitnessCount {
  district: string;
  legal_dong: string;
  facility_records: number;
  source_id: string;
  spatial_unit: string;
}

export interface FitnessFacility {
  source_row: string;
  district: string;
  legal_dong: string;
  name: string;
  address: string | null;
  reference_date: string;
  facility_type: string;
  geocoding_status: string;
  source_id: string;
}

export const fitnessCounts: FitnessCount[] = fitnessCountSnapshot;
export const fitnessFacilities: FitnessFacility[] = fitnessFacilitySnapshot;
export const dongs: Dong[] = snapshot.dongs;
export const libraries: Library[] = librarySnapshot;
export const snapshotDate = snapshot.snapshot_date;
export const districts = Array.from(new Set(dongs.map(dong => dong.district)));
