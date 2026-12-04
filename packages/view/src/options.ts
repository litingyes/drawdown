import { type Id } from "@drawdown/core";
import { type CapabilityRegistry } from "@drawdown/schema";
import { type Direction } from "./direction.ts";
import { type ViewConstraints } from "./constraints.ts";

export type ViewSelectorKind = "type" | "trait" | "id" | "group";

export interface ViewSelector {
  readonly kind: ViewSelectorKind;
  readonly value: string;
}

export interface ViewGroup {
  readonly name: string;
  readonly members: readonly Id[];
}

export interface ProjectOptions {
  readonly registry: CapabilityRegistry;
  readonly id?: string;
  readonly name?: string;
  readonly direction?: Direction;
  readonly include?: readonly ViewSelector[];
  readonly exclude?: readonly ViewSelector[];
  readonly groups?: readonly ViewGroup[];
  readonly constraints?: ViewConstraints;
}
