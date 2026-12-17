export type GraphKind = "lock" | "note";
export type GraphStatus = "proposed" | "locked" | "superseded" | "n/a";

export type VaultGraphNode = {
  id: string;
  title: string;
  kind: GraphKind | string;
  status: GraphStatus | string;
  path: string;
  repos?: string[];
};

export type VaultGraphEdge = {
  from: string;
  to: string;
  kind: string;
};

export type VaultGraph = {
  nodes: VaultGraphNode[];
  edges: VaultGraphEdge[];
};
