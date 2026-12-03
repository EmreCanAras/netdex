import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Dot } from 'lucide-react';
import { wikiApi } from '../api/client';
import type { SpeciesSummary, TaxonTreeNode } from '../types/wiki';
import { getLifeStatusMeta } from '../utils/taxonomyAndTime';
import { WikiLink } from './WikiLink';

export const CladeTreeExplorer: React.FC<{
  focusTaxonId?: number | null;
  highlightSpeciesId?: number | null;
  genusSiblings?: SpeciesSummary[];
}> = ({ focusTaxonId, highlightSpeciesId, genusSiblings }) => {
  const [nodesById, setNodesById] = useState<Map<number, TaxonTreeNode>>(new Map());
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [loadingIds, setLoadingIds] = useState<Set<number>>(new Set());
  const [genusSpeciesMap, setGenusSpeciesMap] = useState<Map<number, SpeciesSummary[]>>(new Map());
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setInitialLoading(true);

    const load = async () => {
      try {
        if (focusTaxonId) {
          const nodes = await wikiApi.getTaxonNeighborhood(focusTaxonId);
          if (cancelled) return;
          const map = new Map<number, TaxonTreeNode>();
          const parentIdsWithLoadedChildren = new Set<number>();
          for (const n of nodes) {
            map.set(n.taxonId, n);
            if (n.parentTaxonId != null) {
              parentIdsWithLoadedChildren.add(n.parentTaxonId);
            }
          }
          parentIdsWithLoadedChildren.add(focusTaxonId);
          setNodesById(map);
          setExpandedIds(parentIdsWithLoadedChildren);

          // Also fetch species if focusTaxonId is a GENUS/SUBGENUS
          const focusNode = map.get(focusTaxonId);
          if (focusNode && focusNode.directSpeciesCount > 0) {
            const spList = await wikiApi.listSpecies({ taxonId: focusTaxonId, limit: 40 });
            if (!cancelled) {
              setGenusSpeciesMap((prev) => new Map(prev).set(focusTaxonId, spList));
            }
          }
        } else {
          const roots = await wikiApi.getRootTaxa();
          if (cancelled) return;
          const map = new Map<number, TaxonTreeNode>();
          roots.forEach((r) => map.set(r.taxonId, r));
          // Auto-expand Eukaryota -> Animalia -> Phyla on initial load!
          const exp = new Set<number>();
          for (const r of roots) {
            exp.add(r.taxonId);
            const kids = await wikiApi.getChildTaxa(r.taxonId);
            kids.forEach((k) => {
              map.set(k.taxonId, k);
              exp.add(k.taxonId);
            });
            for (const k of kids) {
              const grandKids = await wikiApi.getChildTaxa(k.taxonId);
              grandKids.forEach((gk) => map.set(gk.taxonId, gk));
            }
          }
          if (!cancelled) {
            setNodesById(map);
            setExpandedIds(exp);
          }
        }
      } finally {
        if (!cancelled) setInitialLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [focusTaxonId]);

  const childrenByParent = useMemo(() => {
    const map = new Map<number | null, TaxonTreeNode[]>();
    for (const node of nodesById.values()) {
      const key = node.parentTaxonId ?? null;
      const arr = map.get(key) || [];
      arr.push(node);
      map.set(key, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => b.subtreeSpeciesCount - a.subtreeSpeciesCount || a.taxonName.localeCompare(b.taxonName));
    }
    return map;
  }, [nodesById]);

  const toggleNode = async (node: TaxonTreeNode) => {
    const isExp = expandedIds.has(node.taxonId);
    if (isExp) {
      const next = new Set(expandedIds);
      next.delete(node.taxonId);
      setExpandedIds(next);
      return;
    }

    const nextExp = new Set(expandedIds).add(node.taxonId);
    setExpandedIds(nextExp);

    const alreadyLoadedChildren = (childrenByParent.get(node.taxonId) || []).length > 0;
    const needsChildren = node.childTaxonCount > 0 && !alreadyLoadedChildren;
    const needsSpecies = node.directSpeciesCount > 0 && !genusSpeciesMap.has(node.taxonId);

    if (needsChildren || needsSpecies) {
      setLoadingIds((s) => new Set(s).add(node.taxonId));
      try {
        if (needsChildren) {
          const kids = await wikiApi.getChildTaxa(node.taxonId);
          setNodesById((prev) => {
            const copy = new Map(prev);
            kids.forEach((k) => copy.set(k.taxonId, k));
            return copy;
          });
        }
        if (needsSpecies) {
          const sp = await wikiApi.listSpecies({ taxonId: node.taxonId, limit: 50 });
          setGenusSpeciesMap((prev) => new Map(prev).set(node.taxonId, sp));
        }
      } finally {
        setLoadingIds((s) => {
          const copy = new Set(s);
          copy.delete(node.taxonId);
          return copy;
        });
      }
    }
  };

  const renderBranch = (parentId: number | null, depth: number): React.ReactNode => {
    const nodes = childrenByParent.get(parentId) || [];
    if (nodes.length === 0) return null;

    return (
      <ul style={{ listStyle: 'none', margin: 0, paddingLeft: depth === 0 ? 0 : 20 }}>
        {nodes.map((node) => {
          const hasExpandable = node.childTaxonCount > 0 || node.directSpeciesCount > 0;
          const isExpanded = expandedIds.has(node.taxonId);
          const isLoading = loadingIds.has(node.taxonId);
          const isFocus = focusTaxonId === node.taxonId;
          const isItalic = node.taxonomicRank === 'GENUS' || node.taxonomicRank === 'SUBGENUS';
          const directSpecies = genusSpeciesMap.get(node.taxonId) || [];

          return (
            <li key={node.taxonId} style={{ margin: '3px 0' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 7px',
                  borderRadius: 2,
                  background: isFocus ? '#eaf3ff' : 'transparent',
                  border: isFocus ? '1px solid #a3c1f7' : '1px solid transparent',
                }}
              >
                {hasExpandable ? (
                  <button
                    type="button"
                    onClick={() => toggleNode(node)}
                    style={{
                      border: 'none',
                      background: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      color: '#54595d',
                    }}
                    aria-label={isExpanded ? 'Collapse clade' : 'Expand clade'}
                  >
                    {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                ) : (
                  <Dot size={15} color="#a2a9b1" />
                )}

                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: '#54595d',
                    background: '#eaecf0',
                    padding: '1px 5px',
                    borderRadius: 2,
                  }}
                >
                  {node.taxonomicRank}
                </span>

                <WikiLink entityType="taxon" id={node.taxonId} italic={isItalic}>
                  <strong>{node.taxonName}</strong>
                </WikiLink>

                <span style={{ fontSize: '0.75rem', color: '#54595d' }}>
                  ({node.subtreeSpeciesCount} {node.subtreeSpeciesCount === 1 ? 'species' : 'species'}
                  {node.subtreeExtinctCount > 0 ? `, †${node.subtreeExtinctCount} extinct` : ''})
                </span>

                {isLoading && <span style={{ fontSize: '0.73rem', color: '#3366cc' }}>loading…</span>}
              </div>

              {isExpanded && renderBranch(node.taxonId, depth + 1)}

              {isExpanded && directSpecies.length > 0 && (
                <ul style={{ listStyle: 'none', margin: '2px 0 4px', paddingLeft: 26 }}>
                  {directSpecies.map((sp) => {
                    const st = getLifeStatusMeta(sp.lifeStatus);
                    const isSelf = highlightSpeciesId === sp.speciesId;
                    return (
                      <li
                        key={sp.speciesId}
                        style={{
                          padding: '2px 6px',
                          fontSize: '0.83rem',
                          background: isSelf ? '#fef6e7' : 'transparent',
                          borderRadius: 2,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span style={{ color: '#72777d', fontSize: '0.72rem' }}>SPECIES</span>
                        <WikiLink entityType="species" id={sp.speciesId} italic>
                          {isSelf ? <strong>{sp.scientificName}</strong> : sp.scientificName}
                        </WikiLink>
                        {sp.primaryCommonName && (
                          <span style={{ color: '#54595d', fontSize: '0.78rem' }}>— {sp.primaryCommonName}</span>
                        )}
                        <span className="status-badge" style={{ background: st.bg, color: st.fg }}>
                          {st.code}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="lab-panel" style={{ padding: '12px 16px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid #eaecf0',
          paddingBottom: 8,
          marginBottom: 10,
          fontSize: '0.83rem',
        }}
      >
        <div>
          <strong>Interactive Hierarchical Clade Browser</strong>{' '}
          <span style={{ color: '#54595d' }}>
            — Expand branches to inspect child ranks, extant biodiversity, and †fossil lineages
          </span>
        </div>
      </div>

      {initialLoading ? (
        <div style={{ padding: 18, color: '#54595d' }}>Loading taxonomic hierarchy…</div>
      ) : (
        <div style={{ maxHeight: 440, overflowY: 'auto' }}>{renderBranch(null, 0)}</div>
      )}

      {genusSiblings && genusSiblings.length > 0 && (
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #eaecf0' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>
            Congeneric Species (Same Genus):
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {genusSiblings.map((sib) => {
              const st = getLifeStatusMeta(sib.lifeStatus);
              return (
                <span
                  key={sib.speciesId}
                  style={{
                    border: '1px solid #c8ccd1',
                    background: '#ffffff',
                    padding: '3px 8px',
                    borderRadius: 2,
                    fontSize: '0.8rem',
                  }}
                >
                  <WikiLink entityType="species" id={sib.speciesId} italic>
                    {st.isExtinct ? '†' : ''}
                    {sib.scientificName}
                  </WikiLink>
                  {sib.primaryCommonName && (
                    <span style={{ color: '#54595d', marginLeft: 4 }}>({sib.primaryCommonName})</span>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
