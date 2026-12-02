import { type DraftReference, type Id, type SourceSpan } from "@drawdown/core";

export interface LookupProbe {
  readonly kind: "symbol" | "child";
  readonly scope: string;
  readonly name: string;
  readonly found: boolean;
  readonly id?: Id;
  readonly symbolKind?: "element" | "relationship";
  readonly implicit?: boolean;
}

export interface SiteEndpoint {
  readonly parts: readonly string[];
  readonly id: Id;
  readonly ref: DraftReference;
  readonly probes: readonly LookupProbe[];
}

export interface ImplicitCreation {
  readonly id: Id;
  readonly alias: string;
  readonly scope: string;
  readonly endpoint: number;
}

export interface SiteRecord {
  readonly key: string;
  readonly scope: string;
  readonly endpoints: readonly SiteEndpoint[];
  readonly implicits: readonly ImplicitCreation[];
  readonly relationships: readonly Id[];
}

export interface RecordedSite {
  readonly span: SourceSpan;
  readonly record: SiteRecord;
}

export interface ResolutionGraph {
  readonly sites: readonly RecordedSite[];
}
