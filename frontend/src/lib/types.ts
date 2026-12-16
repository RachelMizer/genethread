export type Kind = 'case' | 'sequence' | 'tree' | 'note' | 'spread' | 'comparison'
export type TabType = 'blank' | 'sequence' | 'case' | 'note' | 'tree' | 'comparison'

export interface User {
  id: string
  username: string
  first_name: string
  last_name: string
  email: string
  role: 'user' | 'manager'
  is_manager: boolean
  date_joined: string
  last_login: string | null
  support_email?: string
  archive_days?: number
}

export interface RecordRef {
  kind: Kind
  id: string
  label: string
  title: string
  subtitle: string
  accessed_at?: string
  updated_at?: string
}

export interface Case {
  id: string
  case_number: string
  title: string
  subject_last_name: string
  subject_first_name: string
  subject_display: string
  agency: string
  jurisdiction: string
  case_type: string
  legal_basis: string
  status: string
  description: string
  original_filename: string
  file_sha256: string
  file_size: number
  has_file: boolean
  is_synthetic: boolean
  created_by_name: string
  created_at: string
  updated_at: string
}

export interface Sequence {
  id: string
  number: number
  title: string
  subject_first_name: string
  subject_last_name: string
  subject_display: string
  case: string | null
  case_number: string | null
  codis_specimen_id: string
  blood_type: string
  dna_type: string
  collection_date: string | null
  received_date: string | null
  reference_build: string
  details: string
  format: string
  format_display: string
  compressed: boolean
  original_filename: string
  file_size: number
  sha256: string
  index_status: 'none' | 'pending' | 'running' | 'ready' | 'failed' | 'n/a'
  index_progress: number
  index_error: string
  contig_count: number
  total_bases: number
  is_synthetic: boolean
  is_reference_sample: boolean
  created_by_name: string
  str_profile: StrProfile
  str_profile_source: string
  str_profile_updated_at: string | null
  created_at: string
  updated_at: string
}

export interface Note {
  id: string
  number: number
  title: string
  content_md?: string
  case: string | null
  case_number: string | null
  created_by_name: string
  created_at: string
  updated_at: string
  archived_at: string | null
  archived_by_name: string
  purge_at: string | null
}

export type Sex = 'female' | 'male' | 'unknown'
export interface TreeMember {
  id: string
  first_name: string
  last_name: string
  sex: Sex
  birth_date: string | null
  death_date: string | null
  birth_location: string
  death_location: string
  marital_status: string
  vital_status: string
  notes: string
  sequence: string | null
  pos_x: number
  pos_y: number
}
export interface TreeRelationship {
  id: string
  source: string
  target: string
  relationship_type: string
  evidence_state: string
  start_date: string | null
  end_date: string | null
  notes: string
}
export interface Tree {
  id: string
  number: number
  name: string
  description: string
  case: string | null
  case_number: string | null
  viewport: Record<string, number>
  is_synthetic: boolean
  members: TreeMember[]
  relationships: TreeRelationship[]
  member_count?: number
  created_by_name: string
  created_at: string
  updated_at: string
}

export interface SpreadTab {
  id: string
  type: TabType
  ref: string | null
  title: string
}
export interface Spread {
  id: string
  number: number
  name: string
  case: string | null
  case_number: string | null
  state: { tabs?: SpreadTab[]; active?: string }
  tab_count: number
  created_by_name: string
  created_at: string
  updated_at: string
}

export interface Report {
  id: string
  title: string
  spread: string | null
  tabs: { type: string; ref: string; title: string }[]
  sha256: string
  page_count: number
  status: 'draft' | 'spooled' | 'printed'
  created_by_name: string
  created_at: string
}

/** Imperative handle every tab viewer exposes to its page or spread. */
export interface ViewerHandle {
  save: () => Promise<void>
  isDirty: () => boolean
  zoomIn?: () => void
  zoomOut?: () => void
  addMember?: () => void
}

/** STR marker profile: locus -> two alleles (e.g. { D8S1179: ['13', '15'], AMEL: ['X', 'Y'] }). */
export type StrProfile = Record<string, string[]>

export type Hypothesis = 'same_source' | 'parent_child' | 'full_sibling' | 'half_sibling' | 'other_kinship' | 'exploratory'
export type LocusState = 'match' | 'partial' | 'none' | 'missing'

export interface LocusResult {
  locus: string
  chromosome: string
  left: string[]
  right: string[]
  shared: string[]
  sex_marker: boolean
  range: [number, number] | null
  state: LocusState
}

export interface PositionBin { start: number; same: number; diff: number; missing: number }
export interface PositionContig {
  name: string; start: number; end: number; compared_length: number
  positions: number; same: number; diff: number; missing: number; bins: PositionBin[]
}

export interface ComparisonResult {
  method_version: string
  str: {
    available: boolean; left_has_profile: boolean; right_has_profile: boolean
    loci: LocusResult[]
    summary: { panel: string; compared_loci: number; missing_loci: number; match: number; partial: number; none: number
      share_any: number; alleles_shared: number; alleles_compared: number; left_loci: number; right_loci: number }
    assessment: { test: string; outcome: 'not_excluded' | 'excluded' | 'inconclusive' | 'descriptive' | 'not_comparable'
      inconsistent_loci: string[]; statement: string }
  }
  positions: {
    available: boolean; reason?: string; note?: string; window_bases?: number
    contigs: PositionContig[]; left_only?: string[]; right_only?: string[]
    summary: { contigs?: number; positions?: number; same?: number; diff?: number; missing?: number; identity?: number | null }
  }
}

export interface ComparisonSide {
  id: string; number: number; subject_display: string; codis_specimen_id: string
  case: string | null; case_number: string | null; dna_type: string; collection_date: string | null
  format: string; index_status: string; is_synthetic: boolean; is_reference_sample: boolean; str_profile_source: string
}

export interface Comparison {
  id: string
  number: number
  name: string
  left: string
  right: string
  left_label: string
  right_label: string
  hypothesis: Hypothesis
  hypothesis_display: string
  case: string | null
  case_number: string | null
  created_by_name: string
  created_at: string
  updated_at: string
  run_at: string | null
  share_any: string
  left_detail?: ComparisonSide
  right_detail?: ComparisonSide
  notes?: string
  result?: ComparisonResult
  method_version?: string
}

export const HYPOTHESES: { value: Hypothesis; label: string; help: string }[] = [
  { value: 'exploratory', label: 'Exploratory similarity', help: 'Show what the two samples share, with no hypothesis test.' },
  { value: 'same_source', label: 'Same source', help: 'Are both samples from one person? Tests for identical genotypes at every compared locus.' },
  { value: 'parent_child', label: 'Parent–child', help: 'Tests for at least one shared allele at every compared locus.' },
  { value: 'full_sibling', label: 'Full siblings', help: 'Descriptive only: siblings can share no alleles at some loci.' },
  { value: 'half_sibling', label: 'Half siblings', help: 'Descriptive only.' },
  { value: 'other_kinship', label: 'Other kinship', help: 'Descriptive only (e.g. aunt/uncle, cousin, grandparent).' },
]
