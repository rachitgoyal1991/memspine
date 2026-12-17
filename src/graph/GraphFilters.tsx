import type { ReactNode } from "react";
import type { VaultGraph } from "../types/graph";
import {
  buildFolderTree,
  nodeColor,
  type FilterState,
} from "./graphModel";

export type GraphFiltersProps = {
  graph: VaultGraph;
  filters: FilterState;
  onChange: (f: FilterState) => void;
};

function countByField(values: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function toggleSet(set: Set<string>, value: string): Set<string> {
  const next = new Set(set);
  if (next.has(value)) {
    next.delete(value);
  } else {
    next.add(value);
  }
  return next;
}

function setAll(values: string[]): Set<string> {
  return new Set(values);
}

function setNone(): Set<string> {
  return new Set();
}

function FilterSection({
  title,
  allNone,
  children,
}: {
  title: string;
  allNone?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="graph-filter-section">
      <div className="graph-filter-section-head">
        <h4>{title}</h4>
        {allNone}
      </div>
      <div className="graph-filter-options">{children}</div>
    </section>
  );
}

export function GraphFilters({ graph, filters, onChange }: GraphFiltersProps) {
  const kindCounts = countByField(graph.nodes.map((n) => n.kind));
  const statusCounts = countByField(graph.nodes.map((n) => n.status));
  const edgeCounts = countByField(graph.edges.map((e) => e.kind));
  const repoCounts = countByField(
    graph.nodes.flatMap((n) => n.repos ?? []),
  );
  const folders = buildFolderTree(graph.nodes);

  const kinds = [...kindCounts.keys()].sort();
  const statuses = [...statusCounts.keys()].sort();
  const edgeKinds = [...edgeCounts.keys()].sort();
  const repos = [...repoCounts.keys()].sort();

  return (
    <aside className="graph-filters">
      <p className="section-label">Filters</p>

      <FilterSection
        title="Kind"
        allNone={
          <div className="graph-filter-allnone">
            <button
              type="button"
              className="linkish"
              onClick={() => onChange({ ...filters, kinds: setAll(kinds) })}
            >
              All
            </button>
            <span className="muted">|</span>
            <button
              type="button"
              className="linkish"
              onClick={() => onChange({ ...filters, kinds: setNone() })}
            >
              None
            </button>
          </div>
        }
      >
        {kinds.map((kind) => (
          <label key={kind} className="graph-filter-row">
            <input
              type="checkbox"
              checked={filters.kinds.has(kind)}
              onChange={() =>
                onChange({ ...filters, kinds: toggleSet(filters.kinds, kind) })
              }
            />
            <span
              className="graph-color-swatch"
              style={{ background: nodeColor(kind) }}
              aria-hidden
            />
            <span className="graph-filter-label">
              {kind}
              <span className="muted"> ({kindCounts.get(kind) ?? 0})</span>
            </span>
          </label>
        ))}
        {kinds.length === 0 && <p className="muted graph-filter-empty">None</p>}
      </FilterSection>

      <FilterSection
        title="Status"
        allNone={
          <div className="graph-filter-allnone">
            <button
              type="button"
              className="linkish"
              onClick={() =>
                onChange({ ...filters, statuses: setAll(statuses) })
              }
            >
              All
            </button>
            <span className="muted">|</span>
            <button
              type="button"
              className="linkish"
              onClick={() => onChange({ ...filters, statuses: setNone() })}
            >
              None
            </button>
          </div>
        }
      >
        {statuses.map((status) => (
          <label key={status} className="graph-filter-row">
            <input
              type="checkbox"
              checked={filters.statuses.has(status)}
              onChange={() =>
                onChange({
                  ...filters,
                  statuses: toggleSet(filters.statuses, status),
                })
              }
            />
            <span className="graph-filter-label">
              {status}
              <span className="muted"> ({statusCounts.get(status) ?? 0})</span>
            </span>
          </label>
        ))}
        {statuses.length === 0 && (
          <p className="muted graph-filter-empty">None</p>
        )}
      </FilterSection>

      {repos.length > 0 && (
        <FilterSection
          title="Repo"
          allNone={
            <div className="graph-filter-allnone">
              <button
                type="button"
                className="linkish"
                onClick={() => onChange({ ...filters, repos: setAll(repos) })}
              >
                All
              </button>
              <span className="muted">|</span>
              <button
                type="button"
                className="linkish"
                onClick={() => onChange({ ...filters, repos: setNone() })}
              >
                None
              </button>
            </div>
          }
        >
          {repos.map((repo) => (
            <label key={repo} className="graph-filter-row">
              <input
                type="checkbox"
                checked={filters.repos.has(repo)}
                onChange={() =>
                  onChange({
                    ...filters,
                    repos: toggleSet(filters.repos, repo),
                  })
                }
              />
              <span className="graph-filter-label">
                {repo}
                <span className="muted"> ({repoCounts.get(repo) ?? 0})</span>
              </span>
            </label>
          ))}
        </FilterSection>
      )}

      <FilterSection
        title="Edge kind"
        allNone={
          <div className="graph-filter-allnone">
            <button
              type="button"
              className="linkish"
              onClick={() =>
                onChange({ ...filters, edgeKinds: setAll(edgeKinds) })
              }
            >
              All
            </button>
            <span className="muted">|</span>
            <button
              type="button"
              className="linkish"
              onClick={() => onChange({ ...filters, edgeKinds: setNone() })}
            >
              None
            </button>
          </div>
        }
      >
        {edgeKinds.map((kind) => (
          <label key={kind} className="graph-filter-row">
            <input
              type="checkbox"
              checked={filters.edgeKinds.has(kind)}
              onChange={() =>
                onChange({
                  ...filters,
                  edgeKinds: toggleSet(filters.edgeKinds, kind),
                })
              }
            />
            <span className="graph-filter-label">
              {kind}
              <span className="muted"> ({edgeCounts.get(kind) ?? 0})</span>
            </span>
          </label>
        ))}
        {edgeKinds.length === 0 && (
          <p className="muted graph-filter-empty">None</p>
        )}
      </FilterSection>

      <FilterSection title="Display">
        <label className="graph-filter-row">
          <input
            type="checkbox"
            checked={filters.showLabels}
            onChange={() =>
              onChange({ ...filters, showLabels: !filters.showLabels })
            }
          />
          <span className="graph-filter-label">Show labels</span>
        </label>
      </FilterSection>

      <FilterSection title="Search">
        <input
          className="graph-filter-search"
          type="search"
          placeholder="Title or id…"
          value={filters.search}
          onChange={(e) => onChange({ ...filters, search: e.target.value })}
        />
      </FilterSection>

      <FilterSection title="Folder">
        <div className="graph-folder-list">
          <button
            type="button"
            className={
              filters.pathPrefix === null
                ? "graph-folder-btn active"
                : "graph-folder-btn"
            }
            onClick={() => onChange({ ...filters, pathPrefix: null })}
          >
            All
            <span className="muted"> ({graph.nodes.length})</span>
          </button>
          {folders.map((folder) => (
            <button
              key={folder.pathPrefix}
              type="button"
              className={
                filters.pathPrefix === folder.pathPrefix
                  ? "graph-folder-btn active"
                  : "graph-folder-btn"
              }
              onClick={() =>
                onChange({ ...filters, pathPrefix: folder.pathPrefix })
              }
            >
              {folder.name}
              <span className="muted"> ({folder.count})</span>
            </button>
          ))}
        </div>
      </FilterSection>
    </aside>
  );
}
