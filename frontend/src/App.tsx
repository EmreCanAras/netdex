import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { HoverPreviewProvider } from './components/WikiLink';
import {
  CollectionArticlePage,
  EcosystemArticlePage,
  IntervalArticlePage,
  RegionArticlePage,
  TaxonArticlePage,
} from './pages/EntityPortalPages';
import {
  CreateSpeciesPage,
  GlobalNetworkStudioPage,
  HabitatAtlasPage,
  SpeciesDirectoryPage,
  TreeOfLifePage,
} from './pages/ExplorePages';
import { MainPage } from './pages/MainPage';
import { SpeciesArticlePage } from './pages/SpeciesArticlePage';
import { WorldHabitatMapPage } from './pages/WorldHabitatMapPage';

const AtlasPage = lazy(() => import('./pages/AtlasPage').then(module => ({ default: module.AtlasPage })));

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <HoverPreviewProvider>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<Suspense fallback={null}><AtlasPage /></Suspense>} />
          <Route path="/wiki" element={<MainPage />} />
          <Route path="/wiki/species" element={<SpeciesDirectoryPage />} />
          <Route path="/wiki/species/:id" element={<SpeciesArticlePage />} />
          <Route path="/wiki/taxon/:id" element={<TaxonArticlePage />} />
          <Route path="/wiki/ecosystem/:id" element={<EcosystemArticlePage />} />
          <Route path="/wiki/region/:id" element={<RegionArticlePage />} />
          <Route path="/wiki/interval/:id" element={<IntervalArticlePage />} />
          <Route path="/wiki/collection/:id" element={<CollectionArticlePage />} />
          <Route path="/wiki/new" element={<CreateSpeciesPage />} />
          <Route path="/explore/map" element={<WorldHabitatMapPage />} />
          <Route path="/explore/network" element={<GlobalNetworkStudioPage />} />
          <Route path="/explore/habitats" element={<HabitatAtlasPage />} />
          <Route path="/explore/taxonomy" element={<TreeOfLifePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HoverPreviewProvider>
    </BrowserRouter>
  );
};
